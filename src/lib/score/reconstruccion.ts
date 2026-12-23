import { computeTechnicals, cuantiles, VENTANA_CICLO_DIAS } from '../indicators.js';
import { computeOpportunityScore, type ScoreSources } from './opportunityScore.js';

// =============================================================================
// La temperatura del mercado, día a día, reconstruida con datos reales.
//
// Con las MISMAS funciones que el termómetro de hoy (computeTechnicals y
// computeOpportunityScore) y, para cada día, solo lo que se sabía ese día:
// la serie de cierres hasta esa fecha, el MVRV y sus cuatro años anteriores y
// el Fear & Greed de ese día. Así se actualiza sola, sin base de datos: antes
// el histórico solo existía si había un Redis donde ir guardando un punto al
// día, y en producción no lo hay.
//
// Votan los bloques que tienen historia: ciclo, técnico, sentimiento, recorrido
// del último año y liquidez (stablecoins, liquidez neta de la Fed y M2, cada
// una desde el día en que se publicó). Derivados y red no la tienen gratis, así
// que su peso se reparte entre los demás, igual que hace el termómetro cuando
// una fuente no responde. El punto de hoy lo pone la app con los siete.
// =============================================================================

export interface TemperaturaHistorica {
  /** Primer día (YYYY-MM-DD); los siguientes van seguidos, uno por día. */
  desde: string;
  /** Score de oportunidad de cada día (0-100); la app enseña su riesgo, 100 − score. */
  scores: number[];
  /** Peso nominal con datos de cada día (%): el de los bloques que tenían historia. */
  cobertura: number[];
  /** Qué series de liquidez han entrado (las que respondieron). */
  liquidez: ('stablecoins' | 'fed' | 'm2')[];
}

/** Series de liquidez con historia, cada una con su fecha de dato. */
export interface LiquidezHistorica {
  /** Capital total en stablecoins de dólar, diario. */
  stablecoins?: readonly { t: number; y: number }[] | null;
  /** Liquidez neta de la Fed (nivel), semanal. */
  fed?: readonly { t: number; y: number }[] | null;
  /** M2 interanual (%), mensual, fechada el día 1 de su mes. */
  m2?: readonly { t: number; y: number }[] | null;
}

/**
 * Cuándo se conoce cada dato: la M2 de un mes sale hacia el cuarto martes del
 * mes siguiente (≈ 55 días después del día 1); el balance semanal de la Fed,
 * al día siguiente. Sin este retraso, el pasado «sabría» cosas antes de tiempo.
 */
const RETRASO_M2_MS = 55 * 86_400_000;
const RETRASO_FED_MS = 2 * 86_400_000;
/** La ventana de la liquidez neta de la Fed: la misma que la del tablero macro. */
const VENTANA_FED_MS = 56 * 86_400_000;

const DAY = 86_400_000;
/** Cierres que necesita cada día: los cuantiles de cuatro años de la distancia a la media de 200 semanas. */
const CIERRES_POR_DIA = VENTANA_CICLO_DIAS + 1400 + 40;

const diaDe = (t: number) => Math.floor(t / DAY) * DAY;

export function reconstruirTemperatura(
  cierres: readonly { t: number; price: number }[],
  mvrv: readonly { t: number; y: number }[],
  fng: readonly { t: number; value: number }[],
  /** Fechas (ISO) de los halvings ya ocurridos, en orden. */
  halvings: readonly string[],
  dias = 730,
  liquidez: LiquidezHistorica = {},
): TemperaturaHistorica {
  if (cierres.length < CIERRES_POR_DIA) throw new Error('faltan cierres para reconstruir la temperatura');

  // Un cierre por día natural, sin huecos: un día sin dato repite el anterior.
  const porDia = new Map(cierres.map((c) => [diaDe(c.t), c.price]));
  const primero = diaDe(cierres[0]!.t);
  const ultimo = diaDe(cierres[cierres.length - 1]!.t);
  const fechas: number[] = [];
  const precios: number[] = [];
  for (let t = primero, p = cierres[0]!.price; t <= ultimo; t += DAY) {
    p = porDia.get(t) ?? p;
    fechas.push(t);
    precios.push(p);
  }

  // El MVRV de cada día (el último conocido si falta alguno).
  const mvrvPorDia = new Map(mvrv.filter((m) => m.y > 0).map((m) => [diaDe(m.t), m.y]));
  const mvrvDe: (number | null)[] = [];
  let mvrvPrevio: number | null = null;
  for (const t of fechas) {
    mvrvPrevio = mvrvPorDia.get(t) ?? mvrvPrevio;
    mvrvDe.push(mvrvPrevio);
  }
  const fngPorDia = new Map(fng.map((f) => [diaDe(f.t), f.value]));
  // Cada halving con el índice de su día en la serie.
  const halvingsIdx = halvings
    .map((h) => diaDe(Date.parse(h)))
    .sort((a, b) => a - b)
    .map((t) => ({ t, idx: fechas.findIndex((f) => f >= t) }));

  const desde = Math.max(fechas.length - dias, CIERRES_POR_DIA);
  let ath = 0;
  for (let i = 0; i < desde; i++) ath = Math.max(ath, precios[i]!);

  const ordenada = (xs: readonly { t: number; y: number }[] | null | undefined) =>
    xs && xs.length > 0 ? [...xs].filter((x) => Number.isFinite(x.y)).sort((a, b) => a.t - b.t) : null;
  const stables = ordenada(liquidez.stablecoins);
  const fed = ordenada(liquidez.fed);
  const m2 = ordenada(liquidez.m2);
  /** Último punto con fecha ≤ t (búsqueda binaria). */
  const enOAntes = (xs: { t: number; y: number }[], t: number) => {
    let lo = 0;
    let hi = xs.length - 1;
    let found: { t: number; y: number } | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid]!.t <= t) {
        found = xs[mid]!;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found;
  };

  const scores: number[] = [];
  const cobertura: number[] = [];
  for (let i = desde; i < fechas.length; i++) {
    const t = fechas[i]!;
    const precio = precios[i]!;
    ath = Math.max(ath, precio);

    // Los cierres hasta ese día, con el ciclo desde su último halving.
    const inicio = Math.max(0, i - CIERRES_POR_DIA + 1);
    const tramo = precios.slice(inicio, i + 1);
    const halving = halvingsIdx.filter((h) => h.t <= t).pop();
    const tech = computeTechnicals(tramo, {
      cycleStartIndex: halving && halving.idx >= inicio ? halving.idx - inicio : undefined,
    });

    const m = mvrvDe[i] ?? null;
    const ventanaMvrv = mvrvDe
      .slice(Math.max(0, i - VENTANA_CICLO_DIAS + 1), i + 1)
      .filter((v): v is number => v != null);
    // Si a alternative.me le falta un día, vale el del día anterior.
    const fg = fngPorDia.get(t) ?? fngPorDia.get(t - DAY) ?? null;

    // Liquidez, con lo publicado hasta ese día.
    let stablecoinChange30dPct: number | null = null;
    if (stables) {
      const hoy = enOAntes(stables, t);
      const antes = enOAntes(stables, t - 30 * DAY);
      if (hoy && antes && antes.y > 0 && t - hoy.t <= 3 * DAY) {
        stablecoinChange30dPct = Number(((hoy.y / antes.y - 1) * 100).toFixed(2));
      }
    }
    let fedLiquidityChangePct: number | null = null;
    let fedLiquidityWeeks: number | null = null;
    if (fed) {
      const ultimo = enOAntes(fed, t - RETRASO_FED_MS);
      const base = ultimo ? enOAntes(fed, ultimo.t - VENTANA_FED_MS) : null;
      if (ultimo && base && base.y > 0) {
        fedLiquidityChangePct = ((ultimo.y - base.y) / base.y) * 100;
        fedLiquidityWeeks = Math.round((ultimo.t - base.t) / (7 * DAY));
      }
    }
    const m2Dato = m2 ? enOAntes(m2, t - RETRASO_M2_MS) : null;

    const fuentes: ScoreSources = {
      drawdownFromAthPct: ath > 0 ? Math.min(0, (precio / ath - 1) * 100) : null,
      price: precio,
      mvrv: m,
      nupl: m != null ? 1 - 1 / m : null,
      puell: null,
      cycleLow: tech.cycleLow,
      cycleHigh: tech.cycleHigh,
      daysSinceHalving: halving == null ? null : Math.round((t - halving.t) / DAY),
      rsi14: tech.rsi14,
      sma50: tech.sma50,
      sma200: tech.sma200,
      sma200w: tech.sma200w,
      cross: tech.cross,
      return30d: tech.return30d,
      return90d: tech.return90d,
      return365d: tech.return365d,
      fearGreed: fg,
      fearGreedLabel: null,
      fundingRate: null,
      openInterestChange24hPct: null,
      longShortRatio: null,
      stablecoinChange30dPct,
      // La misma regla que la tendencia de DefiLlama en el servidor.
      stablecoinTrend:
        stablecoinChange30dPct == null
          ? null
          : Math.abs(stablecoinChange30dPct) < 1
            ? 'estable'
            : stablecoinChange30dPct > 0
              ? 'expansion'
              : 'contraccion',
      fedLiquidityChangePct,
      fedLiquidityWeeks,
      m2YoyPct: m2Dato?.y ?? null,
      hashrateEhs: null,
      nextDifficultyAdjustmentPct: null,
      mempoolBlocksToClear: null,
      volatility30d: tech.volatility30d,
      cuantiles: {
        mvrv: cuantiles(ventanaMvrv),
        mayer: tech.cuantiles4a?.mayer ?? null,
        dist200w: tech.cuantiles4a?.dist200w ?? null,
        ret365: tech.cuantiles4a?.ret365 ?? null,
      },
    };
    const r = computeOpportunityScore(fuentes);
    scores.push(r.score);
    cobertura.push(r.cobertura);
  }

  if (scores.length === 0) throw new Error('sin días que reconstruir');
  return {
    desde: new Date(fechas[desde]!).toISOString().slice(0, 10),
    scores,
    cobertura,
    liquidez: [...(stables ? ['stablecoins' as const] : []), ...(fed ? ['fed' as const] : []), ...(m2 ? ['m2' as const] : [])],
  };
}
