import { swr } from '../cache.js';
import { metaFromCache, type ProviderResult } from '../respond.js';
import { getDailySeries } from './dailySeries.js';
import { getFearGreedHistory } from './alternativeme.js';
import { getDailyMetrics } from './coinmetrics.js';
import { getStablecoinHistory } from './defillama.js';
import { getMacroHistory } from './fred.js';
import { getHalvingDates } from './halvingFacts.js';
import { VENTANA_CICLO_DIAS } from '../../../src/lib/indicators.js';
import { reconstruirTemperatura, type TemperaturaHistorica } from '../../../src/lib/score/reconstruccion.js';

// =============================================================================
// La temperatura del mercado de los últimos dos años, reconstruida día a día
// con datos reales (src/lib/score/reconstruccion.ts). Se rehace sola cada 6 h,
// sin base de datos: el día nuevo entra en cuanto se publica su cierre.
//
// Cada serie es opcional menos la de precios: si el MVRV, el Fear & Greed o
// alguna de liquidez no responden, sus bloques quedan sin nota esos días y su
// peso se reparte, como en el termómetro.
// =============================================================================

const DAY = 86_400_000;
const DIAS = 730;

const opcional = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (err) {
    console.warn(`[temperatura] serie no disponible: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
};

const fechaMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

export async function getTemperaturaHistorica(): Promise<ProviderResult<TemperaturaHistorica>> {
  const r = await swr('temperatura:historica:v1', { ttlMs: 6 * 60 * 60_000, staleMs: 7 * DAY }, async () => {
    const desdeMvrv = new Date(Date.now() - (DIAS + VENTANA_CICLO_DIAS + 60) * DAY).toISOString().slice(0, 10);
    const [series, fng, mvrv, stables, m2, fed, halvings] = await Promise.all([
      getDailySeries(),
      opcional(getFearGreedHistory()),
      opcional(getDailyMetrics(['CapMVRVCur'], desdeMvrv)),
      opcional(getStablecoinHistory()),
      opcional(getMacroHistory('liquidez')),
      opcional(getMacroHistory('liquidez-fed')),
      getHalvingDates(),
    ]);
    const aSerie = (h: { data: { points: { at: string; value: number }[] } } | null) =>
      h ? h.data.points.map((p) => ({ t: fechaMs(p.at), y: p.value })) : null;
    return reconstruirTemperatura(
      series.points,
      mvrv?.CapMVRVCur ?? [],
      fng?.data ?? [],
      halvings,
      DIAS,
      { stablecoins: stables, m2: aSerie(m2), fed: aSerie(fed) },
    );
  });
  return { data: r.value, meta: metaFromCache('temperatura:historica', r.status, r.storedAt) };
}
