import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error — módulo JS de datos de ejemplo, sin tipos.
import { altseason, dashboard, historial } from '../../../e2e/fixtures.mjs';

// Redis en memoria y entorno falsos: se prueba el flujo, no la red.
const almacen = new Map<string, string>();
vi.mock('../cache.js', () => ({
  sharedCacheConfig: () => ({ url: 'https://redis', token: 't' }),
  redis: async (cmd: (string | number)[]) => {
    const [op, key, val, ...resto] = cmd.map(String);
    if (op === 'GET') return almacen.get(key!) ?? null;
    if (op === 'SET') {
      if (resto.includes('NX') && almacen.has(key!)) return null;
      almacen.set(key!, val!);
      return 'OK';
    }
    if (op === 'DEL') return almacen.delete(key!) ? 1 : 0;
    if (op === 'INCR') {
      const n = Number(almacen.get(key!) ?? 0) + 1;
      almacen.set(key!, String(n));
      return n;
    }
    return 1;
  },
}));
vi.mock('../runtimeEnv.js', () => ({ readEnv: (k: string) => (k === 'DEEPSEEK_API_KEY' ? 'sk-prueba' : undefined) }));

const { construirFicha } = await import('./ficha.js');
const { cifrasNoVerificadas, numerosDe } = await import('./verificar.js');
const { costeUsd, esHoraPunta } = await import('./deepseek.js');
const { generarAnalisis, leerAnalisis, revisarRespuesta, tocaGenerar } = await import('./index.js');

const AHORA = new Date('2026-12-24T04:30:00Z');
const ficha = construirFicha(dashboard.data, altseason.data, historial.data.temperatura, AHORA);

/** Una respuesta del modelo que solo usa cifras de la ficha. */
function respuestaBuena(f: Record<string, any>) {
  return {
    titular: `Bitcoin en ${f.precio.dolares} con la temperatura en ${f.temperatura.riesgo}`,
    resumen: `El precio cotiza a ${f.precio.dolares}, ${f.precio.caidaDesdeMaximo} desde su máximo. La temperatura marca ${f.temperatura.riesgo}.`,
    puntos: [
      { titulo: 'Precio y ciclo', texto: `En 24 horas ${f.precio.cambio24h}; en 30 días, ${f.precio.cambio30d}.` },
      { titulo: 'Temperatura', texto: `Riesgo ${f.temperatura.riesgo}, ${f.temperatura.lectura.toLowerCase()}.` },
      { titulo: 'Sentimiento', texto: `El miedo y codicia está en ${f.sentimiento.miedoYCodicia}.` },
      { titulo: 'Macro', texto: `${f.macroEEUU.aFavorDelRiesgo} indicadores a favor del riesgo.` },
    ],
    riesgos: ['La caída puede continuar.'],
    vigilar: ['Si el sentimiento sale del miedo.'],
    tono: 'prudente',
  };
}

describe('Atalaya AI · ficha del día', () => {
  it('lleva los datos de la web ya escritos como se leen, sin huecos', () => {
    const f = ficha as Record<string, any>;
    expect(f.fecha).toBe('2026-12-24');
    expect(f.precio.dolares).toMatch(/^\d{1,3}(\.\d{3})* \$$/);
    expect(typeof f.temperatura.riesgo).toBe('number');
    expect(f.temperatura.bloques.length).toBeGreaterThan(3);
    expect(f.faseDelCiclo.fase).toBeTruthy();
    expect(f.macroEEUU.indicadores.length).toBeGreaterThan(0);
    expect(f.altseason.lectura).toBeTruthy();
    expect(JSON.stringify(f)).not.toMatch(/undefined|NaN|null/);
  });
});

describe('Atalaya AI · verificación de cifras', () => {
  it('lee números en español', () => {
    expect(numerosDe('47.072 $, −62,7 % y 0,97')).toEqual([47072, 62.7, 0.97]);
  });

  it('acepta las cifras de la ficha (y sus redondeos) y señala las inventadas', () => {
    const f = { precio: '47.072 $', caida: '−62,7 %', mvrv: '0,97' };
    expect(cifrasNoVerificadas(['Cotiza a unos 47.000 $, un 63 % por debajo; MVRV 0,97.'], f)).toEqual([]);
    expect(cifrasNoVerificadas(['Podría ir a 80.000 $ en 2027 tras 3 semanas.'], f)).toEqual([80000]);
  });

  it('revisa forma y cifras de la respuesta', () => {
    expect(revisarRespuesta(JSON.stringify(respuestaBuena(ficha)), ficha).ok).toBe(true);
    const mala = { ...respuestaBuena(ficha), resumen: 'Bitcoin irá a 150.000 $ el año que viene, según los datos.' };
    const r = revisarRespuesta(JSON.stringify(mala), ficha);
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.motivo).toMatch(/150000/);
    expect(revisarRespuesta('no es json', ficha).ok).toBe(false);
  });
});

describe('Atalaya AI · coste', () => {
  it('distingue hora punta y valle (la tarea de las 04:30 UTC cae en valle)', () => {
    expect(esHoraPunta(new Date('2026-12-24T04:30:00Z'))).toBe(false);
    expect(esHoraPunta(new Date('2026-12-24T02:00:00Z'))).toBe(true);
    expect(esHoraPunta(new Date('2026-12-26T02:00:00Z'))).toBe(false); // sábado
    const uso = { entradaCache: 0, entradaSinCache: 10_000, salida: 8_000 };
    // Pro en valle: (10.000 × 1,32 + 8.000 × 3,96) / 1M / 2.
    expect(costeUsd('deepseek-v4-pro', uso, new Date('2026-12-24T04:30:00Z'))).toBeCloseTo(0.02244, 5);
  });
});

describe('Atalaya AI · generación', () => {
  const llamadas: { url: string; body?: any }[] = [];
  let respuestasModelo: (string | Error)[] = [];

  beforeEach(() => {
    almacen.clear();
    llamadas.length = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      llamadas.push({ url, body });
      if (url.endsWith('/api/dashboard')) return Response.json(dashboard);
      if (url.endsWith('/api/altseason')) return Response.json(altseason);
      if (url.endsWith('/api/historial')) return Response.json(historial);
      if (url.includes('api.deepseek.com')) {
        const r = respuestasModelo.shift();
        if (r instanceof Error) throw r;
        return Response.json({
          choices: [{ message: { content: r }, finish_reason: 'stop' }],
          usage: { prompt_cache_hit_tokens: 0, prompt_cache_miss_tokens: 9000, completion_tokens: 6000 },
        });
      }
      return new Response('no', { status: 404 });
    });
  });

  it('con Pro pensando bien a la primera, lo guarda y se lee', async () => {
    respuestasModelo = [JSON.stringify(respuestaBuena(ficha))];
    const r = await generarAnalisis('https://web', AHORA);
    expect(r.ok).toBe(true);
    const pedido = llamadas.find((l) => l.url.includes('deepseek'))!.body;
    expect(pedido).toMatchObject({ model: 'deepseek-v4-pro', thinking: { type: 'enabled' }, response_format: { type: 'json_object' } });
    const leido = await leerAnalisis();
    expect(leido?.fecha).toBe('2026-12-24');
    expect(leido?.modelo).toBe('deepseek-v4-pro');
    expect(leido?.uso?.costeUsd).toBeGreaterThan(0);
    expect(tocaGenerar(leido, new Date('2026-12-24T12:00:00Z'))).toBe(false);
    expect(tocaGenerar(leido, new Date('2026-12-25T06:00:00Z'))).toBe(true);
    expect(tocaGenerar(leido, new Date('2026-12-25T02:00:00Z'))).toBe(false);
  });

  it('si inventa una cifra, le pide que lo corrija; si Pro falla, lo escribe Flash', async () => {
    const inventada = { ...respuestaBuena(ficha), resumen: 'Bitcoin irá a 150.000 $ el año que viene, según los datos.' };
    respuestasModelo = [JSON.stringify(inventada), new Error('caído'), JSON.stringify(respuestaBuena(ficha))];
    const r = await generarAnalisis('https://web', AHORA);
    expect(r.ok).toBe(true);
    expect(r.intentos.map((i) => i.modelo)).toEqual(['deepseek-v4-pro', 'deepseek-v4-pro', 'deepseek-flash']);
    expect(r.analisis?.modelo).toBe('deepseek-flash');
    // La corrección lleva la respuesta anterior y el motivo.
    const correccion = llamadas.filter((l) => l.url.includes('deepseek'))[1]!.body;
    expect(correccion.messages.at(-1).content).toMatch(/150000/);
  });

  it('si nada sale bien, no publica nada (se queda el anterior)', async () => {
    respuestasModelo = ['no es json', 'tampoco', 'nada'];
    const r = await generarAnalisis('https://web', AHORA);
    expect(r.ok).toBe(false);
    expect(await leerAnalisis()).toBeNull();
  });

  it('como mucho cuatro intentos al día', async () => {
    for (let i = 0; i < 4; i++) {
      respuestasModelo = ['x', 'x', 'x'];
      await generarAnalisis('https://web', AHORA);
    }
    respuestasModelo = [JSON.stringify(respuestaBuena(ficha))];
    const r = await generarAnalisis('https://web', AHORA);
    expect(r.motivo).toBe('demasiados intentos hoy');
  });
});
