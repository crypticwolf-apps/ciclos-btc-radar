import { z } from 'zod';
import { fetchJson, fetchText } from '../http.js';
import { swr } from '../cache.js';
import { halvingsConocidos, registrarHalving, type HalvingFact } from '../../../src/lib/indicators.js';
import { getHalvingProgress } from './mempool.js';

// =============================================================================
// Los halvings ocurridos, sin depender de una tabla escrita a mano.
//
// La tabla (src/lib/indicators.ts) llega hasta el de 2024. Los siguientes se
// descubren solos: cada 210.000 bloques hay uno, y en cuanto la altura de la
// cadena pasa del siguiente (el 1.050.000, hacia abril de 2028) se pide la
// marca de tiempo real de ese bloque y se añade. Es un hecho de la cadena que
// no cambia, así que se guarda un año.
// =============================================================================

const INTERVALO = 210_000;
const BlockSchema = z.object({ timestamp: z.number() });

/** Recompensa por bloque tras el halving n.º `n` (1 = 2012): 50 / 2^n. */
export function recompensaTras(n: number): string {
  return `${(50 / 2 ** n).toLocaleString('es-ES', { maximumFractionDigits: 8 })} BTC`;
}

/** Alturas de los halvings que la cadena ya ha pasado y que no están en la lista. */
export function halvingsPendientes(altura: number, conocidos: readonly HalvingFact[]): number[] {
  const ultimo = conocidos.reduce((m, h) => Math.max(m, h.block), 0);
  const out: number[] = [];
  for (let b = ultimo + INTERVALO; b <= altura; b += INTERVALO) out.push(b);
  return out;
}

/** Momento (ISO) en que se minó el bloque de esa altura: mempool.space, o Esplora de respaldo. */
async function marcaDelBloque(altura: number): Promise<string> {
  const errores: string[] = [];
  for (const base of ['https://mempool.space/api', 'https://blockstream.info/api']) {
    try {
      const hash = (await fetchText(`${base}/block-height/${altura}`, { provider: 'halving:bloque', timeoutMs: 8000 })).trim();
      if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('hash de bloque inválido');
      const bloque = BlockSchema.parse(await fetchJson<unknown>(`${base}/block/${hash}`, { provider: 'halving:bloque', timeoutMs: 8000 }));
      return new Date(bloque.timestamp * 1000).toISOString().replace('.000Z', 'Z');
    } catch (err) {
      errores.push(`${base}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`Sin la fecha del bloque ${altura} (${errores.join(' · ')})`);
}

/**
 * Los halvings ocurridos hasta hoy, en orden. Si la altura de la cadena no
 * responde, los conocidos: nunca lanza.
 */
export async function getHalvingFacts(): Promise<readonly HalvingFact[]> {
  try {
    const altura = (await getHalvingProgress()).data.blockHeight;
    for (const block of halvingsPendientes(altura, halvingsConocidos())) {
      const r = await swr(`halving:bloque:${block}`, { ttlMs: 365 * 86_400_000, staleMs: 365 * 86_400_000 }, () =>
        marcaDelBloque(block),
      );
      registrarHalving({ year: r.value.slice(0, 4), at: r.value, block, reward: recompensaTras(block / INTERVALO) });
    }
  } catch (err) {
    console.warn(`[halvings] sin comprobar halvings nuevos: ${err instanceof Error ? err.message : String(err)}`);
  }
  return halvingsConocidos();
}

/** Fechas (ISO) de los halvings ocurridos. */
export async function getHalvingDates(): Promise<string[]> {
  return (await getHalvingFacts()).map((h) => h.at);
}
