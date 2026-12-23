import type { DashboardResponse } from '../../types/dashboard.js';
import type { CyclePhaseId } from '../../types/index.js';
import { computeOpportunityScore, type BlockId, type Confidence } from './opportunityScore.js';
import { scoreSourcesFrom } from './sources.js';
import { phaseRule } from '../cycle/phaseRule.js';

// =============================================================================
// Foto del día para el histórico: el Score de Oportunidad y la fase del ciclo,
// calculados con las MISMAS funciones que la app. La toma el servidor con cada
// /api/dashboard y guarda la última de cada día.
// =============================================================================

export interface DailySnapshot {
  /** Día UTC, YYYY-MM-DD. */
  day: string;
  /** Momento de la foto (ISO). */
  at: string;
  score: number;
  confianza: Confidence;
  cobertura: number;
  fase: CyclePhaseId;
  bloques: Partial<Record<BlockId, number | null>>;
  /** Precio de BTC en ese momento, para leer el score frente al precio. */
  precio: number | null;
  /**
   * `true` si el día está reconstruido con los bloques que tienen historia
   * (src/lib/score/reconstruccion.ts) en vez de guardado con los siete.
   */
  reconstruido?: boolean;
}

export function snapshotFrom(d: DashboardResponse, now = new Date()): DailySnapshot {
  const op = computeOpportunityScore(scoreSourcesFrom(d));
  const s = d.market.summary;
  const { id } = phaseRule({
    dd: s?.fromAthPct == null ? null : Math.min(0, Number(s.fromAthPct.toFixed(1))),
    tendencia: d.market.indicators?.trend ?? null,
    rsi: d.market.indicators?.rsi14 ?? null,
    fearGreed: d.market.sentiment?.value ?? null,
  });
  return {
    day: now.toISOString().slice(0, 10),
    at: now.toISOString(),
    score: op.score,
    confianza: op.confianza,
    cobertura: op.cobertura,
    fase: id,
    bloques: Object.fromEntries(op.bloques.map((b) => [b.id, b.score])),
    precio: s?.priceUsd ?? null,
  };
}

/**
 * Foto de hace `dias` días contando desde la última guardada (o la más cercana
 * anterior). `null` si el histórico no llega tan atrás. Los días van del más
 * antiguo al más reciente, como los devuelve /api/historial.
 */
export function snapshotHace(days: readonly DailySnapshot[], dias: number): DailySnapshot | null {
  const last = days[days.length - 1];
  if (!last) return null;
  const objetivo = Date.parse(last.day) - dias * 86_400_000;
  let found: DailySnapshot | null = null;
  for (const d of days) if (Date.parse(d.day) <= objetivo) found = d;
  return found;
}

/** Lo que hace falta del momento actual para ponerlo como el punto de hoy. */
export interface FotoAhora {
  score: number;
  confianza: Confidence;
  cobertura: number;
  bloques?: { id: BlockId; score: number | null }[];
  fase?: CyclePhaseId;
  precio?: number | null;
}

/**
 * El histórico con el dato de AHORA como el punto de hoy: sustituye al de hoy
 * si ya se guardó, o se añade al final. Así «Hoy», los cambios a 7 y 30 días y
 * el termómetro hablan del mismo número: antes el histórico enseñaba la última
 * foto guardada, que podía ser de ayer o de hace unas horas, y no cuadraba con
 * el termómetro de al lado.
 */
export function conHoy(days: readonly DailySnapshot[], ahora: FotoAhora, now = new Date()): DailySnapshot[] {
  const day = now.toISOString().slice(0, 10);
  const last = days[days.length - 1];
  // Con el reloj del dispositivo atrasado, el histórico manda.
  if (last && last.day > day) return [...days];
  const punto: DailySnapshot = {
    day,
    at: now.toISOString(),
    score: ahora.score,
    confianza: ahora.confianza,
    cobertura: ahora.cobertura,
    fase: ahora.fase ?? last?.fase ?? 'acumulacion',
    bloques: ahora.bloques ? Object.fromEntries(ahora.bloques.map((b) => [b.id, b.score])) : (last?.bloques ?? {}),
    precio: ahora.precio ?? last?.precio ?? null,
  };
  return last && last.day === day ? [...days.slice(0, -1), punto] : [...days, punto];
}

/** Bloques que tienen historia: los que votan en los días reconstruidos. */
const CON_HISTORIA: readonly BlockId[] = ['ciclo', 'tecnico', 'sentimiento', 'riesgo'];

/**
 * Cuánto ha cambiado el score en `dias` días (positivo = más oportunidad),
 * comparando lo mismo con lo mismo. Si el día de entonces está reconstruido,
 * el de hoy se cuenta solo con los bloques que entonces votaron (sin derivados
 * ni red, y sin liquidez si aquel día no la tuvo): si no, el cambio mezclaría
 * el movimiento del mercado con el peso de los bloques que el pasado no tiene.
 * `days` ya lleva el de hoy al final (conHoy).
 */
export function cambioComparable(
  days: readonly DailySnapshot[],
  ahora: readonly { id: BlockId; score: number | null; weight: number }[],
  dias: number,
): number | null {
  const last = days[days.length - 1];
  const antes = snapshotHace(days, dias);
  if (!last || !antes) return null;
  if (!antes.reconstruido) return last.score - antes.score;
  // La liquidez (15 de peso) entra si aquel día la tuvo: su cobertura lo dice.
  const ids: readonly BlockId[] = antes.cobertura >= 80 ? [...CON_HISTORIA, 'liquidez'] : CON_HISTORIA;
  const usados = ahora.filter((b) => ids.includes(b.id) && b.score != null);
  const peso = usados.reduce((s, b) => s + b.weight, 0);
  if (peso <= 0) return null;
  const hoy = usados.reduce((s, b) => s + b.score! * b.weight, 0) / peso;
  return Math.round(hoy) - antes.score;
}
