// =============================================================================
// Indicadores técnicos: matemática PURA sobre series de cierres diarios.
// -----------------------------------------------------------------------------
// Este módulo no toca red, DOM ni almacenamiento, así que lo comparten el
// backend (que lo ejecuta una vez sobre el histórico completo y cachea el
// resultado) y los tests. El cliente NO recalcula las series largas en cada
// tick de precio: solo recalcula las distancias contra el precio vivo, que son
// operaciones O(1).
// =============================================================================

/** Media móvil simple de los últimos `period` valores. `null` si no hay datos. */
export function sma(values: number[], period: number): number | null {
  if (values.length < period || period <= 0) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i]!;
  return sum / period;
}

/** RSI clásico de Wilder. Devuelve 0-100. */
export function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gains += d;
    else losses -= d;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
  }
  // Sin ninguna bajada, sobrecompra total (100); sin subidas ni bajadas (serie
  // plana), ni una cosa ni otra: 50, no 100.
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));
}

/**
 * RSI de Wilder para TODA la serie: devuelve un valor por cierre, con `null` en
 * los primeros `period` (aún no hay media que suavizar). Se usa para localizar
 * los suelos históricos de momentum sin recalcular el indicador entero en cada
 * posición, que sería O(n²).
 */
export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gains += d;
    else losses -= d;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const value = () =>
    avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));
  out[period] = value();

  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = value();
  }
  return out;
}

/**
 * Volatilidad realizada ANUALIZADA (%) a partir de la desviación típica de los
 * rendimientos logarítmicos diarios de la ventana indicada.
 */
export function realizedVolatility(closes: number[], window = 30): number | null {
  if (closes.length < window + 1) return null;
  const slice = closes.slice(-(window + 1));
  const logReturns: number[] = [];
  for (let i = 1; i < slice.length; i++) {
    const prev = slice[i - 1]!;
    const cur = slice[i]!;
    if (prev <= 0 || cur <= 0) continue;
    logReturns.push(Math.log(cur / prev));
  }
  if (logReturns.length < 2) return null;
  const mean = logReturns.reduce((a, b) => a + b, 0) / logReturns.length;
  const variance =
    logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
  return Number((Math.sqrt(variance) * Math.sqrt(365) * 100).toFixed(1));
}

/** Rendimiento porcentual frente al cierre de hace `days` días. */
export function returnOver(closes: number[], days: number): number | null {
  if (closes.length <= days) return null;
  const past = closes[closes.length - 1 - days]!;
  const now = closes[closes.length - 1]!;
  if (past <= 0) return null;
  return Number((((now - past) / past) * 100).toFixed(1));
}


// --- Percentiles: dónde está un valor frente a su propia historia ---------------

/** Días de historia con que se compara cada métrica: un ciclo de halving. */
export const VENTANA_CICLO_DIAS = 1461;

/**
 * Cuantiles 0 %, 5 %, …, 100 % de una lista (interpolación lineal), redondeados
 * a 4 cifras significativas. Con 21 números se describe la distribución de
 * cuatro años de datos sin mandar los cuatro años al navegador.
 */
export function cuantiles(valores: readonly number[], pasos = 20): number[] | null {
  // Un Float64Array se ordena como números sin función de comparación: varias
  // veces más rápido, y la reconstrucción diaria de la temperatura lo hace
  // cuatro veces por día reconstruido.
  const v = Float64Array.from(valores.filter(Number.isFinite)).sort();
  if (v.length < 365) return null;
  return Array.from({ length: pasos + 1 }, (_, k) => {
    const pos = (k / pasos) * (v.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(v.length - 1, lo + 1);
    const x = v[lo]! + (v[hi]! - v[lo]!) * (pos - lo);
    return Number(x.toPrecision(4));
  });
}

/**
 * Percentil (0-100) de un valor dentro de unos cuantiles equiespaciados (los de
 * `cuantiles`). 0 = el mínimo de la ventana, 100 = el máximo; entre medias, por
 * interpolación lineal. Así se compara el dato EN VIVO con su historia.
 */
export function percentilEn(valor: number, q: readonly number[]): number | null {
  if (!Number.isFinite(valor) || q.length < 2) return null;
  const n = q.length - 1;
  if (valor <= q[0]!) return 0;
  if (valor >= q[n]!) return 100;
  for (let k = 0; k < n; k++) {
    const a = q[k]!;
    const b = q[k + 1]!;
    if (valor <= b) {
      const t = b > a ? (valor - a) / (b - a) : 0.5;
      return ((k + t) / n) * 100;
    }
  }
  return 100;
}

/** Media móvil simple de cada cierre (null mientras no hay `period` cierres). */
function smaSerie(closes: readonly number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i]!;
    if (i >= period) sum -= closes[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Cuantiles de cuatro años de las métricas del precio que puntúa la temperatura. */
export interface CuantilesPrecio {
  /** Distancia del precio a su media de 200 días, en %. */
  mayer: number[] | null;
  /** Distancia a la media de 200 semanas, en %. */
  dist200w: number[] | null;
  /** Rendimiento a un año, en %. */
  ret365: number[] | null;
}

export function cuantilesPrecio(closes: readonly number[], ventana = VENTANA_CICLO_DIAS): CuantilesPrecio {
  const desde = Math.max(0, closes.length - ventana);
  const s200 = smaSerie(closes, 200);
  const s1400 = smaSerie(closes, 1400);
  const mayer: number[] = [];
  const dist200w: number[] = [];
  const ret365: number[] = [];
  for (let i = desde; i < closes.length; i++) {
    const p = closes[i]!;
    if (s200[i]) mayer.push((p / s200[i]! - 1) * 100);
    if (s1400[i]) dist200w.push((p / s1400[i]! - 1) * 100);
    if (i >= 365 && closes[i - 365]! > 0) ret365.push((p / closes[i - 365]! - 1) * 100);
  }
  return { mayer: cuantiles(mayer), dist200w: cuantiles(dist200w), ret365: cuantiles(ret365) };
}

export type MaCross = 'golden' | 'death' | 'ninguno';

/**
 * Cruce entre la media de 50 y la de 200 días.
 *   'golden' → la de 50 está por encima (estructura alcista)
 *   'death'  → la de 50 está por debajo (estructura bajista)
 */
export function maCross(sma50: number | null, sma200: number | null): MaCross {
  if (sma50 == null || sma200 == null) return 'ninguno';
  return sma50 > sma200 ? 'golden' : 'death';
}

/** Posición del precio dentro de un rango, 0 = mínimo, 100 = máximo. */
export function positionInRange(price: number, min: number, max: number): number | null {
  if (!Number.isFinite(price) || max <= min) return null;
  const pct = ((price - min) / (max - min)) * 100;
  return Number(Math.max(0, Math.min(100, pct)).toFixed(1));
}

export type TrendLabel = 'alcista' | 'bajista' | 'lateral';

/** Tendencia según la distancia del precio a su media de 30 días (umbral ±3%). */
export function trendFrom(closes: number[]): TrendLabel {
  const avg = sma(closes, 30);
  if (avg == null) return 'lateral';
  const last = closes[closes.length - 1]!;
  const diff = (last - avg) / avg;
  if (diff > 0.03) return 'alcista';
  if (diff < -0.03) return 'bajista';
  return 'lateral';
}

// --- Halving ----------------------------------------------------------------

export const HALVING_INTERVAL_BLOCKS = 210_000;

/**
 * Halvings ya ocurridos. Altura de bloque, momento exacto en que se minó ese
 * bloque (UTC) y recompensa resultante: son hechos verificables en la propia
 * cadena, no estimaciones, por eso viven como constantes.
 *
 * Los PRECIOS asociados a cada halving NO se guardan aquí: se derivan de la
 * serie histórica real (ver `getHalvingHistory` en el proveedor de Coin
 * Metrics), para que sean auditables y no queden nunca desfasados.
 */
export interface HalvingFact {
  year: string;
  /** Momento exacto en que se minó el bloque del halving (ISO UTC). */
  at: string;
  block: number;
  /** Recompensa por bloque A PARTIR de ese halving. */
  reward: string;
}

export const HALVING_FACTS: readonly HalvingFact[] = [
  { year: '2012', at: '2012-11-28T15:24:38Z', block: 210_000, reward: '25 BTC' },
  { year: '2016', at: '2016-07-09T16:46:13Z', block: 420_000, reward: '12,5 BTC' },
  { year: '2020', at: '2020-05-11T19:23:43Z', block: 630_000, reward: '6,25 BTC' },
  { year: '2024', at: '2024-04-20T00:09:27Z', block: 840_000, reward: '3,125 BTC' },
] as const;

/** Fechas reales (UTC) de los halvings de la tabla. */
export const HALVING_DATES = HALVING_FACTS.map((h) => h.at);

/**
 * Halvings que la cadena ha pasado después de escribir la tabla (el de 2028 y
 * los siguientes). Los añade el servidor en cuanto la altura de bloque supera
 * el del halving, con la marca de tiempo real de ese bloque
 * (api/_lib/providers/halvingFacts.ts): así la app no se queda en el de 2024.
 */
const descubiertos: HalvingFact[] = [];

export function registrarHalving(fact: HalvingFact): void {
  if (HALVING_FACTS.some((h) => h.block === fact.block) || descubiertos.some((h) => h.block === fact.block)) return;
  descubiertos.push(fact);
  descubiertos.sort((a, b) => a.block - b.block);
}

/** Los halvings ocurridos: los de la tabla y los descubiertos después, en orden. */
export function halvingsConocidos(): readonly HalvingFact[] {
  return descubiertos.length === 0 ? HALVING_FACTS : [...HALVING_FACTS, ...descubiertos];
}

/** Meses tras el halving en los que históricamente se ha buscado el pico. */
export const HALVING_PEAK_WINDOW_MONTHS = 18;

export interface HalvingTiming {
  daysSinceLast: number;
  lastHalvingDate: string;
  /** Progreso 0-1 dentro del ciclo de 4 años, por tiempo transcurrido. */
  cycleProgress: number;
}

/** Días desde el último halving y progreso temporal del ciclo. */
export function halvingTiming(nowMs: number = Date.now()): HalvingTiming {
  const fechas = halvingsConocidos().map((h) => h.at);
  const past = fechas.filter((d) => Date.parse(d) <= nowMs);
  const lastHalvingDate = past[past.length - 1] ?? fechas[fechas.length - 1]!;
  const elapsedMs = nowMs - Date.parse(lastHalvingDate);
  // Un ciclo nominal son 210.000 bloques × 10 min ≈ 1458 días.
  const cycleMs = HALVING_INTERVAL_BLOCKS * 10 * 60_000;
  return {
    daysSinceLast: Math.max(0, Math.round(elapsedMs / 86_400_000)),
    lastHalvingDate,
    cycleProgress: Number(Math.max(0, Math.min(1, elapsedMs / cycleMs)).toFixed(4)),
  };
}

// --- Paquete completo de técnicos -------------------------------------------

export interface Technicals {
  rsi14: number | null;
  sma50: number | null;
  sma200: number | null;
  /** Media de 200 SEMANAS (1400 cierres diarios): suelo histórico del ciclo. */
  sma200w: number | null;
  cross: MaCross;
  volatility30d: number | null;
  return7d: number | null;
  return30d: number | null;
  return90d: number | null;
  return365d: number | null;
  trend: TrendLabel;
  /** Mínimo y máximo del ciclo actual (desde el último halving). */
  cycleLow: number | null;
  cycleHigh: number | null;
  minYear: number | null;
  maxYear: number | null;
  /** Nº de cierres diarios usados en el cálculo. */
  samples: number;
  /** Cuantiles de cuatro años de las métricas que puntúa la temperatura. */
  cuantiles4a?: CuantilesPrecio;
}

/**
 * Calcula todos los indicadores de una serie de cierres diarios ordenada de
 * más antiguo a más reciente. Pensado para ejecutarse UNA vez por refresco del
 * histórico (no en cada tick de precio).
 */
export function computeTechnicals(
  closes: number[],
  opts: { cycleStartIndex?: number } = {},
): Technicals {
  const cycleSlice =
    opts.cycleStartIndex != null && opts.cycleStartIndex < closes.length
      ? closes.slice(opts.cycleStartIndex)
      : [];
  const yearSlice = closes.slice(-365);

  return {
    rsi14: rsi(closes),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    sma200w: sma(closes, 1400),
    cross: maCross(sma(closes, 50), sma(closes, 200)),
    volatility30d: realizedVolatility(closes, 30),
    return7d: returnOver(closes, 7),
    return30d: returnOver(closes, 30),
    return90d: returnOver(closes, 90),
    return365d: returnOver(closes, 365),
    trend: trendFrom(closes),
    cycleLow: cycleSlice.length > 0 ? Math.min(...cycleSlice) : null,
    cycleHigh: cycleSlice.length > 0 ? Math.max(...cycleSlice) : null,
    minYear: yearSlice.length > 0 ? Math.min(...yearSlice) : null,
    maxYear: yearSlice.length > 0 ? Math.max(...yearSlice) : null,
    samples: closes.length,
    cuantiles4a: cuantilesPrecio(closes),
  };
}
