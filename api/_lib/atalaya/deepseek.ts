import { readEnv } from '../runtimeEnv.js';

// =============================================================================
// Llamada a la API de DeepSeek (formato OpenAI, https://api.deepseek.com).
//
// Modo «pensando» activado y respuesta en JSON. Precios por millón de tokens de
// la página oficial (api-docs.deepseek.com/quick_start/pricing, diciembre de
// 2026): la hora valle cuesta la mitad. Horas punta: 01:00-04:00 y 06:00-10:00
// UTC de lunes a viernes; el resto, valle (por eso la tarea diaria va a las
// 04:30 UTC).
// =============================================================================

export type ModeloDeepSeek = 'deepseek-v4-pro' | 'deepseek-flash';

const PRECIO_PUNTA: Record<ModeloDeepSeek, { cache: number; entrada: number; salida: number }> = {
  'deepseek-v4-pro': { cache: 0.044, entrada: 1.32, salida: 3.96 },
  'deepseek-flash': { cache: 0.006, entrada: 0.3, salida: 1.2 },
};

/** ¿Hora punta de DeepSeek? (No cuenta los festivos chinos, que también son valle.) */
export function esHoraPunta(t: Date): boolean {
  const dia = t.getUTCDay();
  if (dia === 0 || dia === 6) return false;
  const h = t.getUTCHours();
  return (h >= 1 && h < 4) || (h >= 6 && h < 10);
}

export interface UsoDeepSeek {
  entradaCache: number;
  entradaSinCache: number;
  salida: number;
}

/** Coste en dólares de una llamada, con la tarifa de su hora. */
export function costeUsd(modelo: ModeloDeepSeek, uso: UsoDeepSeek, cuando: Date): number {
  const p = PRECIO_PUNTA[modelo];
  const factor = esHoraPunta(cuando) ? 1 : 0.5;
  const usd = (uso.entradaCache * p.cache + uso.entradaSinCache * p.entrada + uso.salida * p.salida) / 1e6;
  return Number((usd * factor).toFixed(6));
}

export interface Mensaje {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RespuestaDeepSeek {
  contenido: string;
  /** `stop` si terminó bien; `length` si se quedó sin tokens. */
  fin: string;
  uso: UsoDeepSeek;
}

export class ErrorDeepSeek extends Error {}

export function deepseekConfigurado(): boolean {
  return Boolean(readEnv('DEEPSEEK_API_KEY'));
}

export async function llamarDeepSeek(opts: {
  modelo: ModeloDeepSeek;
  mensajes: Mensaje[];
  esfuerzo: 'low' | 'high';
  maxTokens: number;
  timeoutMs: number;
}): Promise<RespuestaDeepSeek> {
  const clave = readEnv('DEEPSEEK_API_KEY');
  if (!clave) throw new ErrorDeepSeek('Falta DEEPSEEK_API_KEY en el servidor');
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), opts.timeoutMs);
  try {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.modelo,
        messages: opts.mensajes,
        thinking: { type: 'enabled' },
        reasoning_effort: opts.esfuerzo,
        max_tokens: opts.maxTokens,
        response_format: { type: 'json_object' },
        stream: false,
      }),
      signal: control.signal,
    });
    const texto = await res.text();
    if (!res.ok) {
      // El cuerpo de error de DeepSeek no lleva la clave; se recorta por si acaso.
      throw new ErrorDeepSeek(`DeepSeek respondió ${res.status}: ${texto.slice(0, 200)}`);
    }
    const json = JSON.parse(texto) as {
      choices?: { message?: { content?: string | null }; finish_reason?: string }[];
      usage?: { prompt_cache_hit_tokens?: number; prompt_cache_miss_tokens?: number; completion_tokens?: number };
    };
    const choice = json.choices?.[0];
    return {
      contenido: choice?.message?.content ?? '',
      fin: choice?.finish_reason ?? 'desconocido',
      uso: {
        entradaCache: json.usage?.prompt_cache_hit_tokens ?? 0,
        entradaSinCache: json.usage?.prompt_cache_miss_tokens ?? 0,
        salida: json.usage?.completion_tokens ?? 0,
      },
    };
  } catch (err) {
    if (err instanceof ErrorDeepSeek) throw err;
    if ((err as Error)?.name === 'AbortError') throw new ErrorDeepSeek(`DeepSeek tardó más de ${Math.round(opts.timeoutMs / 1000)} s`);
    throw new ErrorDeepSeek(`No se pudo llamar a DeepSeek: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(reloj);
  }
}
