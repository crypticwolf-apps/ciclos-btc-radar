import { z } from 'zod';
import { redis, sharedCacheConfig } from '../cache.js';
import type { DashboardResponse } from '../../../src/types/dashboard.js';
import type { AltseasonResponse } from '../../../src/types/altseason.js';
import type { AnalisisDelDia } from '../../../src/types/atalaya.js';
import type { TemperaturaHistorica } from '../../../src/lib/score/reconstruccion.js';
import { construirFicha, type Ficha } from './ficha.js';
import { cifrasNoVerificadas } from './verificar.js';
import {
  costeUsd,
  deepseekConfigurado,
  llamarDeepSeek,
  type Mensaje,
  type ModeloDeepSeek,
  type UsoDeepSeek,
} from './deepseek.js';

// =============================================================================
// Atalaya AI: el análisis del día.
//
// Una vez al día (la tarea programada de las 04:30 UTC, hora valle de DeepSeek)
// se reúnen los datos de la web, se le pasan a DeepSeek V4 Pro en modo
// «pensando» y se guarda el resultado en Redis: todos los visitantes leen el
// mismo análisis, y el coste no crece con las visitas.
//
// Si Pro falla, tarda demasiado o escribe cifras que no están en los datos, se
// le pide que lo corrija una vez; si sigue mal, lo escribe DeepSeek Flash. Si
// tampoco, se queda el análisis anterior: nunca se publica uno con datos
// inventados.
// =============================================================================

const PREFIJO = 'atalaya:v1';
/** Días que se guarda cada análisis. */
const GUARDAR_S = 90 * 86_400;
/** Intentos de generación por día, como mucho (por si algo falla en bucle). */
const MAX_INTENTOS_DIA = 4;
/** Tiempo total que puede tardar una generación (la función tiene 300 s). */
const PRESUPUESTO_MS = 270_000;

export function atalayaConfigurado(): boolean {
  return deepseekConfigurado() && sharedCacheConfig() != null;
}

const diaUtc = (t: Date) => t.toISOString().slice(0, 10);

/** El último análisis guardado, o `null`. */
export async function leerAnalisis(): Promise<AnalisisDelDia | null> {
  if (!atalayaConfigurado()) return null;
  const ultimo = await redis(['GET', `${PREFIJO}:ultimo`]);
  if (typeof ultimo !== 'string') return null;
  const raw = await redis(['GET', `${PREFIJO}:dia:${ultimo}`]);
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as AnalisisDelDia;
  } catch {
    return null;
  }
}

// --- Datos del día ------------------------------------------------------------

/** Pide una ruta de la propia web (los mismos datos y la misma caché que ven los visitantes). */
async function propia<T>(base: string, ruta: string): Promise<T | null> {
  try {
    const res = await fetch(`${base}${ruta}`, { signal: AbortSignal.timeout(45_000), headers: { 'user-agent': 'atalaya-ai' } });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; data?: T };
    return json.ok ? (json.data ?? null) : null;
  } catch {
    return null;
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function datosDelDia(base: string, ahora = new Date()): Promise<Ficha> {
  // El panel completo: si alguna fuente aún carga (arranque en frío), se espera
  // un poco y se vuelve a pedir, para no analizar con huecos.
  let dash: DashboardResponse | null = null;
  for (let i = 0; i < 4; i++) {
    dash = await propia<DashboardResponse>(base, '/api/dashboard');
    if (dash && !(dash.pending?.length)) break;
    await espera(7_000);
  }
  if (!dash?.market.summary) throw new Error('el panel no respondió');
  const [alt, hist] = await Promise.all([
    propia<AltseasonResponse>(base, '/api/altseason'),
    propia<{ temperatura?: TemperaturaHistorica | null }>(base, '/api/historial'),
  ]);
  return construirFicha(dash, alt, hist?.temperatura ?? null, ahora);
}

// --- Lo que se le pide al modelo ---------------------------------------------

export const INSTRUCCIONES = `Eres Atalaya AI, el analista de Ciclos Crypto, una web en español sobre el ciclo de Bitcoin. Cada día escribes un análisis breve del mercado para personas que no son expertas.

Reglas:
- Usa SOLO los datos de la ficha que te paso. No añadas datos, noticias ni cifras que no estén en ella.
- Cada cifra que escribas debe salir de la ficha, copiada tal como aparece (puedes redondearla). No calcules cifras nuevas.
- La temperatura y su riesgo: 0 es el contexto más favorable y 100 el riesgo máximo.
- No predigas precios ni des recomendaciones de inversión. Describe el contexto, qué lo explica y qué conviene vigilar.
- Si hay señales que se contradicen, dilo y explica por qué pueden convivir.
- Pocas cifras y bien elegidas: como mucho dos o tres por punto, las que expliquen algo. Explica qué significan, no las enumeres.
- Con verbos como «sube», «cae» o «baja», escribe la cifra sin signo («cae un 22,9 %», no «cae un -22,9 %»).
- Llama a la temperatura «la temperatura del mercado» (por ejemplo, «en 23, contexto favorable»), no «temperatura de riesgo».
- Español de España, claro y sereno, sin jerga innecesaria ni exclamaciones.

Responde SOLO con un objeto JSON con esta forma:
{
  "titular": "una frase de 6 a 14 palabras con lo esencial del día",
  "resumen": "2 o 3 frases con la foto general",
  "puntos": [{"titulo": "2 a 4 palabras", "texto": "2 o 3 frases"}],
  "riesgos": ["una frase por riesgo"],
  "vigilar": ["una frase por cosa que vigilar en los próximos días"],
  "tono": "favorable" | "neutral" | "prudente"
}
Entre 4 y 6 puntos (por ejemplo: precio y ciclo, temperatura, sentimiento y derivados, on-chain, macro y liquidez, altcoins), 2 o 3 riesgos y 2 o 3 cosas que vigilar.`;

const RespuestaSchema = z.object({
  titular: z.string().min(10).max(200),
  resumen: z.string().min(20).max(1200),
  puntos: z.array(z.object({ titulo: z.string().min(2).max(80), texto: z.string().min(10).max(900) })).min(3).max(7),
  riesgos: z.array(z.string().min(5).max(400)).min(1).max(5),
  vigilar: z.array(z.string().min(5).max(400)).min(1).max(5),
  tono: z.enum(['favorable', 'neutral', 'prudente']),
});

type Contenido = z.infer<typeof RespuestaSchema>;

/** Lee y comprueba la respuesta: JSON con la forma pedida y sin cifras inventadas. */
export function revisarRespuesta(texto: string, ficha: Ficha): { ok: true; contenido: Contenido } | { ok: false; motivo: string } {
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    return { ok: false, motivo: 'la respuesta no es JSON' };
  }
  const p = RespuestaSchema.safeParse(json);
  if (!p.success) return { ok: false, motivo: `la respuesta no tiene la forma pedida (${p.error.issues[0]?.path.join('.') ?? '?'})` };
  const c = p.data;
  const textos = [c.titular, c.resumen, ...c.puntos.flatMap((x) => [x.titulo, x.texto]), ...c.riesgos, ...c.vigilar];
  const dudosas = cifrasNoVerificadas(textos, ficha);
  if (dudosas.length > 0) return { ok: false, motivo: `cifras que no están en los datos: ${dudosas.join(', ')}` };
  return { ok: true, contenido: c };
}

// --- Generación ---------------------------------------------------------------

interface Intento {
  modelo: ModeloDeepSeek;
  esfuerzo: 'low' | 'high';
  timeoutMs: number;
  /** Si es una segunda vuelta para corregir el anterior. */
  corrige?: boolean;
}

const INTENTOS: Intento[] = [
  { modelo: 'deepseek-v4-pro', esfuerzo: 'high', timeoutMs: 170_000 },
  { modelo: 'deepseek-v4-pro', esfuerzo: 'low', timeoutMs: 90_000, corrige: true },
  { modelo: 'deepseek-flash', esfuerzo: 'high', timeoutMs: 80_000 },
];

export interface ResultadoGeneracion {
  ok: boolean;
  analisis?: AnalisisDelDia;
  motivo?: string;
  intentos: { modelo: string; resultado: string }[];
}

/** Escribe el análisis del día y lo guarda. Nunca lanza. */
export async function generarAnalisis(base: string, ahora = new Date()): Promise<ResultadoGeneracion> {
  const intentos: ResultadoGeneracion['intentos'] = [];
  if (!atalayaConfigurado()) return { ok: false, motivo: 'sin configurar', intentos };
  const fecha = diaUtc(ahora);
  const lock = `${PREFIJO}:generando`;
  // Uno a la vez: la tarea programada y una visita no deben generar a la par.
  if ((await redis(['SET', lock, ahora.toISOString(), 'NX', 'EX', 330])) !== 'OK') {
    return { ok: false, motivo: 'ya se está generando', intentos };
  }
  try {
    const n = Number(await redis(['INCR', `${PREFIJO}:intentos:${fecha}`]));
    await redis(['EXPIRE', `${PREFIJO}:intentos:${fecha}`, 2 * 86_400]);
    if (n > MAX_INTENTOS_DIA) return { ok: false, motivo: 'demasiados intentos hoy', intentos };

    const inicio = Date.now();
    const ficha = await datosDelDia(base, ahora);
    const base0: Mensaje[] = [
      { role: 'system', content: INSTRUCCIONES },
      { role: 'user', content: `Ficha de datos del ${fecha}:\n${JSON.stringify(ficha)}` },
    ];
    let anterior: { contenido: string; motivo: string } | null = null;
    const uso: UsoDeepSeek = { entradaCache: 0, entradaSinCache: 0, salida: 0 };
    let coste = 0;

    for (const intento of INTENTOS) {
      if (intento.corrige && !anterior) continue;
      const quedan = PRESUPUESTO_MS - (Date.now() - inicio);
      if (quedan < 30_000) break;
      const mensajes: Mensaje[] =
        intento.corrige && anterior
          ? [
              ...base0,
              { role: 'assistant', content: anterior.contenido },
              { role: 'user', content: `Corrígelo: ${anterior.motivo}. Usa solo cifras de la ficha. Devuelve el JSON completo.` },
            ]
          : base0;
      try {
        const r = await llamarDeepSeek({
          modelo: intento.modelo,
          mensajes,
          esfuerzo: intento.esfuerzo,
          maxTokens: 24_000,
          timeoutMs: Math.min(intento.timeoutMs, quedan - 5_000),
        });
        uso.entradaCache += r.uso.entradaCache;
        uso.entradaSinCache += r.uso.entradaSinCache;
        uso.salida += r.uso.salida;
        coste += costeUsd(intento.modelo, r.uso, ahora);
        const revisada = r.fin === 'stop' ? revisarRespuesta(r.contenido, ficha) : { ok: false as const, motivo: `terminó por ${r.fin}` };
        if (!revisada.ok) {
          intentos.push({ modelo: intento.modelo, resultado: revisada.motivo });
          // Solo se corrige lo que se puede corregir: una respuesta con forma.
          anterior = r.fin === 'stop' && r.contenido.trim() ? { contenido: r.contenido, motivo: revisada.motivo } : null;
          continue;
        }
        const analisis: AnalisisDelDia = {
          fecha,
          generadoEn: new Date().toISOString(),
          modelo: intento.modelo,
          ...revisada.contenido,
          uso: { entrada: uso.entradaCache + uso.entradaSinCache, salida: uso.salida, costeUsd: Number(coste.toFixed(5)) },
        };
        await redis(['SET', `${PREFIJO}:dia:${fecha}`, JSON.stringify(analisis), 'EX', GUARDAR_S]);
        await redis(['SET', `${PREFIJO}:ultimo`, fecha]);
        intentos.push({ modelo: intento.modelo, resultado: 'publicado' });
        return { ok: true, analisis, intentos };
      } catch (err) {
        intentos.push({ modelo: intento.modelo, resultado: err instanceof Error ? err.message : String(err) });
        anterior = null;
      }
    }
    return { ok: false, motivo: 'ningún intento dio un análisis válido', intentos };
  } catch (err) {
    return { ok: false, motivo: err instanceof Error ? err.message : String(err), intentos };
  } finally {
    await redis(['DEL', lock]).catch(() => undefined);
  }
}

/**
 * ¿Toca generar al pasar una visita? Solo si falta el de hoy y ya pasó la hora
 * de la tarea programada (si falló, lo repara la primera visita), o si no hay
 * ninguno todavía (el primero, nada más configurarlo).
 */
export function tocaGenerar(ultimo: AnalisisDelDia | null, ahora = new Date()): boolean {
  if (!ultimo) return true;
  return ultimo.fecha < diaUtc(ahora) && ahora.getUTCHours() >= 5;
}
