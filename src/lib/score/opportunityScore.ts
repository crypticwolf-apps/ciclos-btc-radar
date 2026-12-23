// =============================================================================
// SCORE DE OPORTUNIDAD (0-100)
// -----------------------------------------------------------------------------
// Cómo está construido y por qué:
//
//   · Siete BLOQUES temáticos independientes. Cada uno produce su propia nota
//     de 0 a 100 (0 = riesgo máximo, 100 = oportunidad máxima) y tiene un peso.
//     El resultado es la media ponderada. Así ningún dato suelto puede mover el
//     score entero: como mucho mueve su bloque, y el bloque pesa lo que pesa.
//
//   · Un bloque SIN datos vale `null`, no cero. Tratar «no lo sé» como «cero»
//     hundiría el score cada vez que cayera una API. En su lugar su peso se
//     REDISTRIBUYE proporcionalmente entre los bloques que sí tienen datos, y
//     se rebaja la CONFIANZA declarada.
//
//   · Todo el cálculo es determinista y explicable: cada bloque publica los
//     datos que ha usado, su nota, su peso efectivo y una explicación en una
//     frase. La interfaz puede mostrar exactamente de dónde sale el número.
//
//   · Lo que se ENSEÑA es su lectura de riesgo (`riesgoDe`): 0 = contexto más
//     favorable y 100 = riesgo máximo, como un termómetro que se calienta. El
//     cálculo, los bloques y el histórico guardado siguen en esta escala de
//     oportunidad; la vuelta se da solo al mostrarlo.
//
// El score describe el CONTEXTO, no predice el precio ni es una recomendación.
// =============================================================================

import { dec } from '../numberEs.js';
import { percentilEn } from '../indicators.js';

export type BlockId =
  | 'ciclo'
  | 'tecnico'
  | 'sentimiento'
  | 'derivados'
  | 'liquidez'
  | 'red'
  | 'riesgo';

export interface ScoreInput {
  label: string;
  value: string;
  /** Aclaración corta bajo el valor («percentil 46 en 4 años»). */
  nota?: string;
}

export interface ScoreBlock {
  id: BlockId;
  label: string;
  /** Nota 0-100 del bloque, o `null` si no hay datos suficientes. */
  score: number | null;
  /** Peso nominal (suman 100 entre los siete). */
  weight: number;
  /** Peso real aplicado tras redistribuir el de los bloques sin datos. */
  effectiveWeight: number;
  /** Datos concretos usados, para que el usuario pueda auditarlo. */
  inputs: ScoreInput[];
  explanation: string;
  /** Fecha del dato más relevante del bloque (ISO), si se conoce. */
  updatedAt: string | null;
}

export type Confidence = 'alta' | 'media' | 'baja';

export interface OpportunityScore {
  score: number;
  etiqueta: string;
  resumen: string;
  confianza: Confidence;
  /** Porcentaje del peso nominal que sí tiene datos (0-100). */
  cobertura: number;
  bloquesDisponibles: number;
  bloquesTotales: number;
  /** Nombres de los bloques sin datos. */
  faltantes: string[];
  bloques: ScoreBlock[];
  /** Motivos que más elevan y más reducen el score. */
  suben: string[];
  bajan: string[];
}

// --- Utilidades --------------------------------------------------------------

const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));

/**
 * Interpola linealmente un valor entre dos extremos y lo lleva a 0-100.
 * `at0` produce 0 y `at100` produce 100 (pueden ir en orden inverso).
 */
function scale(value: number, at0: number, at100: number): number {
  if (at0 === at100) return 50;
  return clamp(((value - at0) / (at100 - at0)) * 100);
}

/**
 * Nota por PERCENTIL frente a los últimos cuatro años: 100 si el dato de hoy es
 * el más bajo de la ventana, 0 si es el más alto. `null` sin cuantiles.
 *
 * Por qué: los techos de cada ciclo llegan con valores cada vez más bajos. En
 * el de 2025 el MVRV marcó 2,29, la distancia a la media de 200 semanas +132 %
 * y la de 200 días +18 %, cuando los umbrales fijos de este cálculo (3,5, +300 %
 * y +50 %) eran los de 2013-2021. Con ellos el techo de 2025 salía «exigente»
 * y no «riesgo elevado». Frente a los cuatro años anteriores, los cuatro techos
 * y los cuatro suelos de la historia salen en su sitio.
 */
function porPercentil(valor: number, q: readonly number[] | null | undefined): number | null {
  if (!q || q.length < 2) return null;
  const p = percentilEn(valor, q);
  return p == null ? null : clamp(100 - p);
}

/** «percentil 46 en 4 años», para enseñar bajo el dato; sin cuantiles, nada. */
const pctNota = (valor: number, q: readonly number[] | null | undefined): { nota?: string } => {
  const p = q ? percentilEn(valor, q) : null;
  return p == null ? {} : { nota: `percentil ${Math.round(p)} en 4 años` };
};

// --- Entradas ----------------------------------------------------------------

export interface ScoreSources {
  drawdownFromAthPct: number | null; // negativo
  price: number | null;
  mvrv: number | null;
  nupl: number | null;
  puell: number | null;
  cycleLow: number | null;
  cycleHigh: number | null;
  daysSinceHalving: number | null;

  rsi14: number | null;
  sma50: number | null;
  sma200: number | null;
  sma200w: number | null;
  cross: 'golden' | 'death' | 'ninguno';
  return30d: number | null;
  return90d: number | null;
  return365d?: number | null;

  fearGreed: number | null;
  fearGreedLabel: string | null;

  fundingRate: number | null; // tanto por uno, 8 h
  openInterestChange24hPct: number | null;
  longShortRatio: number | null;

  stablecoinChange30dPct: number | null;
  stablecoinTrend: 'expansion' | 'contraccion' | 'estable' | null;

  /** Variación % de la liquidez neta de la Fed en `fedLiquidityWeeks` semanas. */
  fedLiquidityChangePct?: number | null;
  fedLiquidityWeeks?: number | null;
  /** M2 de EE. UU., % interanual. */
  m2YoyPct?: number | null;

  hashrateEhs: number | null;
  nextDifficultyAdjustmentPct: number | null;
  mempoolBlocksToClear: number | null;

  volatility30d: number | null;

  /**
   * Cuantiles 0, 5, …, 100 % de los últimos cuatro años de cada métrica de
   * valoración. Con ellos el dato de hoy se compara con su propia historia
   * reciente; sin ellos (respuesta antigua, fuente de respaldo) se usan
   * umbrales fijos.
   */
  cuantiles?: {
    mvrv?: number[] | null;
    mayer?: number[] | null;
    dist200w?: number[] | null;
    ret365?: number[] | null;
  };

  /** Fechas de observación conocidas, por bloque. */
  observedAt?: Partial<Record<BlockId, string | null>>;
}

// --- Bloques -----------------------------------------------------------------

interface Draft {
  id: BlockId;
  label: string;
  weight: number;
  parts: { value: number; label: string; detail: string }[];
  inputs: ScoreInput[];
  explain: (score: number) => string;
}

/** 1) Ciclo: dónde estamos respecto a máximos y a la valoración on-chain. */
function blockCiclo(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];

  if (s.drawdownFromAthPct != null) {
    // -70% desde máximos = 100 (oportunidad), 0% = 0 (riesgo).
    parts.push({
      value: scale(s.drawdownFromAthPct, 0, -70),
      label: 'Caída desde el máximo',
      detail: `${dec(s.drawdownFromAthPct, 1)}%`,
    });
    inputs.push({ label: 'Desde el ATH', value: `${dec(s.drawdownFromAthPct, 1)}%` });
  }

  if (s.mvrv != null) {
    // Frente a sus cuatro últimos años; sin esa historia, umbrales fijos:
    // MVRV 0,8 = suelo histórico (100); 3,5 = sobrecalentado (0).
    const q = s.cuantiles?.mvrv;
    parts.push({
      value: porPercentil(s.mvrv, q) ?? scale(s.mvrv, 3.5, 0.8),
      label: 'MVRV',
      detail: dec(s.mvrv, 2),
    });
    inputs.push({ label: 'MVRV', value: dec(s.mvrv, 2), ...pctNota(s.mvrv, q) });
  }

  // El NUPL es 1 − 1/MVRV: la MISMA información. Antes puntuaba aparte y el
  // MVRV contaba doble en el bloque; ahora se enseña, pero no vota.
  if (s.nupl != null) {
    inputs.push({ label: 'NUPL', value: `${dec(s.nupl * 100, 0)}%` });
  }

  // El Puell Multiple se enseña, pero no vota: desde que los halvings recortan
  // la emisión y los ETF mueven el precio, ya no marca techos (1,47 en el de
  // 2021 y 1,07 en el de 2025, que con su umbral salían «favorables»).
  if (s.puell != null) {
    inputs.push({ label: 'Puell Multiple', value: dec(s.puell, 2) });
  }

  if (s.price != null && s.cycleLow != null && s.cycleHigh != null && s.cycleHigh > s.cycleLow) {
    // El suelo y el techo salen de los cierres diarios hasta ayer: si el precio
    // en vivo los rompe, hoy es el nuevo suelo (0 %) o el nuevo techo (100 %),
    // no un «−1 %» fuera del rango.
    const low = Math.min(s.cycleLow, s.price);
    const high = Math.max(s.cycleHigh, s.price);
    const pos = ((s.price - low) / (high - low)) * 100;
    parts.push({ value: clamp(100 - pos), label: 'Posición en el ciclo', detail: `${dec(pos, 0)}%` });
    inputs.push({ label: 'Posición en el rango del ciclo', value: `${dec(pos, 0)}%` });
  }

  if (s.daysSinceHalving != null) {
    inputs.push({ label: 'Días desde el halving', value: String(s.daysSinceHalving) });
  }

  return {
    id: 'ciclo',
    label: 'Ciclo y distancia a máximos',
    weight: 22,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'El precio está lejos de máximos y la valoración on-chain se sitúa en la parte baja de su rango histórico.'
        : score >= 40
          ? 'El ciclo está en una zona intermedia: ni cerca de máximos ni en valoraciones de suelo.'
          : 'El precio se acerca a máximos y la valoración on-chain está en la parte alta de su rango.',
  };
}

/** 2) Técnico: estructura de medias y momentum. */
function blockTecnico(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];

  if (s.rsi14 != null) {
    // RSI 25 = sobreventa (100); 75 = sobrecompra (0).
    parts.push({ value: scale(s.rsi14, 75, 25), label: 'RSI', detail: dec(s.rsi14, 0) });
    inputs.push({ label: 'RSI (14 d)', value: dec(s.rsi14, 1) });
  }

  if (s.price != null && s.sma200 != null) {
    const dist = ((s.price - s.sma200) / s.sma200) * 100;
    // Frente a sus cuatro últimos años; sin esa historia, comprar un 30% por
    // debajo de la media de 200 d ha sido mejor entrada que un 50% por encima.
    const q = s.cuantiles?.mayer;
    parts.push({
      value: porPercentil(dist, q) ?? scale(dist, 50, -30),
      label: 'Distancia a la media de 200 d',
      detail: `${dec(dist, 1)}%`,
    });
    inputs.push({ label: 'vs. media 200 d', value: `${dist >= 0 ? '+' : ''}${dec(dist, 1)}%`, ...pctNota(dist, q) });
  }

  if (s.price != null && s.sma200w != null) {
    const dist = ((s.price - s.sma200w) / s.sma200w) * 100;
    const q = s.cuantiles?.dist200w;
    parts.push({
      value: porPercentil(dist, q) ?? scale(dist, 300, 0),
      label: 'Distancia a la media de 200 semanas',
      detail: `${dec(dist, 0)}%`,
    });
    inputs.push({ label: 'vs. media 200 sem.', value: `${dist >= 0 ? '+' : ''}${dec(dist, 0)}%`, ...pctNota(dist, q) });
  }

  if (s.cross !== 'ninguno') {
    // Un cruce alcista es señal de tendencia, no de oportunidad barata: pesa poco.
    parts.push({
      value: s.cross === 'golden' ? 58 : 42,
      label: 'Cruce de medias',
      detail: s.cross === 'golden' ? 'media de 50 d por encima' : 'media de 50 d por debajo',
    });
    inputs.push({
      label: 'Cruce 50/200',
      value: s.cross === 'golden' ? 'alcista' : 'bajista',
    });
  }

  if (s.return90d != null) {
    parts.push({ value: scale(s.return90d, 80, -50), label: 'Rendimiento 90 d', detail: `${dec(s.return90d, 1)}%` });
    inputs.push({ label: 'Rendimiento 90 d', value: `${s.return90d >= 0 ? '+' : ''}${dec(s.return90d, 1)}%` });
  }

  return {
    id: 'tecnico',
    label: 'Tendencia técnica',
    weight: 18,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'El precio cotiza por debajo de sus medias de referencia y el momentum está en la zona baja.'
        : score >= 40
          ? 'La estructura técnica está equilibrada respecto a sus medias de largo plazo.'
          : 'El precio cotiza muy por encima de sus medias y el momentum está en la zona alta.',
  };
}

/** 3) Sentimiento: el miedo ajeno como medida de contexto. */
function blockSentimiento(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];

  if (s.fearGreed != null) {
    // Índice invertido: 0 (miedo extremo) = 100 de oportunidad.
    parts.push({ value: 100 - clamp(s.fearGreed), label: 'Miedo y codicia', detail: String(s.fearGreed) });
    // La etiqueta («Miedo extremo»), en la línea de nota: junto al número
    // estrujaba el nombre del dato en tres líneas en el móvil.
    inputs.push({
      label: 'Miedo y codicia',
      value: String(s.fearGreed),
      ...(s.fearGreedLabel ? { nota: s.fearGreedLabel } : {}),
    });
  }

  return {
    id: 'sentimiento',
    label: 'Sentimiento',
    weight: 15,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'Predomina el miedo. Históricamente el pesimismo extremo ha coincidido con mejores puntos de entrada que la euforia.'
        : score >= 40
          ? 'El sentimiento del mercado es neutral.'
          : 'Predomina la codicia, que suele acompañar a fases más avanzadas del ciclo.',
  };
}

/** 4) Derivados: cuánto apalancamiento hay y hacia qué lado. */
function blockDerivados(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];

  if (s.fundingRate != null) {
    const pct8h = s.fundingRate * 100;
    // Funding muy positivo = largos apalancados pagando: mercado recalentado.
    // Centrado en el 0,01 % cada 8 h, el tipo base de los exchanges: ese es el
    // funding NORMAL y vale 50. Antes valía 70, como si fuera una oportunidad.
    parts.push({ value: scale(pct8h, 0.06, -0.04), label: 'Funding', detail: `${dec(pct8h, 4)}%` });
    inputs.push({ label: 'Funding (8 h)', value: `${pct8h >= 0 ? '+' : ''}${dec(pct8h, 4)}%` });
  }

  if (s.openInterestChange24hPct != null) {
    // Interés abierto disparándose = más riesgo de liquidaciones en cadena.
    // Simétrico: sin cambio vale 50 (antes 40, como si fuera algo malo).
    parts.push({
      value: scale(s.openInterestChange24hPct, 12, -12),
      label: 'Interés abierto 24 h',
      detail: `${dec(s.openInterestChange24hPct, 1)}%`,
    });
    inputs.push({
      label: 'Interés abierto 24 h',
      value: `${s.openInterestChange24hPct >= 0 ? '+' : ''}${dec(s.openInterestChange24hPct, 1)}%`,
    });
  }

  if (s.longShortRatio != null) {
    parts.push({ value: scale(s.longShortRatio, 3, 0.8), label: 'Ratio long/short', detail: dec(s.longShortRatio, 2) });
    inputs.push({ label: 'Cuentas largas / cortas', value: dec(s.longShortRatio, 2) });
  }

  return {
    id: 'derivados',
    label: 'Derivados y apalancamiento',
    weight: 12,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'Hay poco apalancamiento alcista acumulado: menos riesgo de liquidaciones en cadena.'
        : score >= 40
          ? 'El apalancamiento está en niveles normales.'
          : 'Hay apalancamiento alcista acumulado y coste de financiación elevado: sube el riesgo de correcciones bruscas.',
  };
}

/**
 * 5) Liquidez: el dinero disponible para entrar, dentro y fuera de cripto.
 *
 * Tres medidas que se complementan: las stablecoins (capital ya dentro del
 * ecosistema), la liquidez neta de la Fed (dinero del banco central que de
 * verdad circula, la que más se ha movido con Bitcoin) y la M2 (la masa
 * monetaria de fondo, más lenta). Se puntúa la DIRECCIÓN y el ritmo, no el
 * nivel: lo que ha acompañado a Bitcoin es que la liquidez crezca o se contraiga.
 */
function blockLiquidez(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];
  const signo = (v: number) => (v >= 0 ? '+' : '');

  if (s.stablecoinChange30dPct != null) {
    // +8% en 30 días es una expansión fuerte; -5%, una contracción marcada.
    parts.push({
      value: scale(s.stablecoinChange30dPct, -5, 8),
      label: 'Stablecoins 30 d',
      detail: `${dec(s.stablecoinChange30dPct, 2)}%`,
    });
    inputs.push({
      label: 'Stablecoins 30 d',
      value: `${signo(s.stablecoinChange30dPct)}${dec(s.stablecoinChange30dPct, 2)}%`,
    });
  }
  if (s.stablecoinTrend) {
    inputs.push({
      label: 'Tendencia de liquidez',
      value:
        s.stablecoinTrend === 'expansion'
          ? 'expansión'
          : s.stablecoinTrend === 'contraccion'
            ? 'contracción'
            : 'estable',
    });
  }

  if (s.fedLiquidityChangePct != null) {
    // ±6% en dos meses son movimientos grandes: así fueron el inicio del QT en
    // 2022 o el vaciado de los repos inversos en 2023-2024.
    const semanas = s.fedLiquidityWeeks ?? 8;
    parts.push({
      value: scale(s.fedLiquidityChangePct, -6, 6),
      label: 'Liquidez neta de la Fed',
      detail: `${dec(s.fedLiquidityChangePct, 1)}%`,
    });
    inputs.push({
      label: `Liquidez neta Fed (${semanas} sem.)`,
      value: `${signo(s.fedLiquidityChangePct)}${dec(s.fedLiquidityChangePct, 1)}%`,
    });
  }

  if (s.m2YoyPct != null) {
    // M2 contrayéndose (-2% interanual, como en 2023) = 0; creciendo al 8%,
    // por encima de su ritmo normal de ~5-6%, = 100.
    parts.push({ value: scale(s.m2YoyPct, -2, 8), label: 'M2 interanual', detail: `${dec(s.m2YoyPct, 1)}%` });
    inputs.push({ label: 'M2 interanual', value: `${signo(s.m2YoyPct)}${dec(s.m2YoyPct, 1)}%` });
  }

  return {
    id: 'liquidez',
    label: 'Liquidez',
    weight: 15,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'La liquidez crece: más capital en stablecoins y más dinero de la Fed circulando, el entorno que ha acompañado a las subidas de Bitcoin.'
        : score >= 40
          ? 'La liquidez se mantiene sin grandes cambios, dentro y fuera de cripto.'
          : 'La liquidez se contrae: sale capital de las stablecoins o la Fed retira dinero del sistema.',
  };
}

/** 6) Red: salud y seguridad de la cadena. */
function blockRed(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];

  if (s.nextDifficultyAdjustmentPct != null) {
    // Una dificultad a la baja es la capitulación de los mineros: los menos
    // eficientes apagan máquinas porque el precio ya no les cubre el coste. Ha
    // llegado cerca de los suelos (−15 % en dic. 2018, −16 % en mar. 2020, −7 %
    // en dic. 2022), así que baja el riesgo: −10 % = 90. Al alza es lo normal en
    // un mercado sano y solo resta un poco si sube muy deprisa: +10 % = 35.
    // Antes puntuaba al revés y una capitulación salía como riesgo máximo.
    const adj = s.nextDifficultyAdjustmentPct;
    parts.push({
      value: adj <= 0 ? 50 + Math.min(-adj, 10) * 4 : 50 - Math.min(adj, 10) * 1.5,
      label: 'Próximo ajuste de dificultad',
      detail: `${dec(adj, 2)}%`,
    });
    inputs.push({
      label: 'Próximo ajuste de dificultad',
      value: `${adj >= 0 ? '+' : ''}${dec(adj, 2)}%`,
    });
  }

  if (s.mempoolBlocksToClear != null) {
    // La congestión no es buena ni mala para el precio, y casi nunca pasa de
    // unas decenas de bloques: puntuada, sumaba siempre unos 45 puntos de
    // «oportunidad» al bloque. Se enseña, pero no vota.
    inputs.push({ label: 'Cola de la mempool', value: `${s.mempoolBlocksToClear} bloques` });
  }

  if (s.hashrateEhs != null) {
    inputs.push({ label: 'Hashrate', value: `${dec(s.hashrateEhs, 0)} EH/s` });
  }

  return {
    id: 'red',
    label: 'Red Bitcoin',
    weight: 6,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'Los mineros capitulan: la dificultad baja porque los menos eficientes apagan máquinas, algo que históricamente ha llegado cerca de los suelos.'
        : score >= 40
          ? 'La red funciona con normalidad: la dificultad apenas cambia.'
          : 'La dificultad sube muy deprisa: entra potencia de minado a un ritmo propio de tramos alcistas avanzados.',
  };
}

/**
 * 7) Riesgo: el recorrido del último año.
 *
 * Cuánto ha subido (o bajado) el precio en un año, en absoluto y frente a los
 * cuatro años anteriores: de todo lo que mide esta temperatura, lo que más ha
 * anticipado los doce meses siguientes. Antes puntuaba la volatilidad de 30
 * días, pero los techos recientes llegaron en calma (un 27 % en el de 2025) y
 * los suelos con la volatilidad disparada (un 75 % en el de 2022): la nota iba
 * al revés en los dos extremos. Se enseña, pero no vota.
 */
function blockRiesgo(s: ScoreSources): Draft {
  const parts: Draft['parts'] = [];
  const inputs: ScoreInput[] = [];
  const signo = (v: number) => (v >= 0 ? '+' : '');

  if (s.return365d != null) {
    // +200 % en un año = 0 (mucho recorrido que deshacer); −60 % = 100.
    parts.push({ value: scale(s.return365d, 200, -60), label: 'Rendimiento 1 año', detail: `${dec(s.return365d, 0)}%` });
    const q = s.cuantiles?.ret365;
    const rel = porPercentil(s.return365d, q);
    if (rel != null) parts.push({ value: rel, label: 'Rendimiento 1 año frente a 4 años', detail: pctNota(s.return365d, q).nota ?? '' });
    inputs.push({ label: 'Rendimiento 1 año', value: `${signo(s.return365d)}${dec(s.return365d, 1)}%`, ...pctNota(s.return365d, q) });
  }

  if (s.return30d != null) {
    inputs.push({ label: 'Rendimiento 30 d', value: `${signo(s.return30d)}${dec(s.return30d, 1)}%` });
  }
  if (s.volatility30d != null) {
    inputs.push({ label: 'Volatilidad anualizada (30 d)', value: `${dec(s.volatility30d, 1)}%` });
  }

  return {
    id: 'riesgo',
    label: 'Recorrido del último año',
    weight: 12,
    parts,
    inputs,
    explain: (score) =>
      score >= 65
        ? 'El precio viene de un año de caídas o de subidas modestas: queda poco recorrido acumulado que deshacer.'
        : score >= 40
          ? 'El recorrido del último año está en niveles habituales para Bitcoin.'
          : 'El precio acumula una subida grande en el último año, de las mayores de los cuatro últimos: más recorrido que se puede deshacer.',
  };
}

// --- Cálculo -----------------------------------------------------------------

/**
 * Sustituye por `null` cualquier número no finito (NaN, ±Infinity) que llegue
 * de una API. Un dato corrupto debe comportarse como un dato AUSENTE —y activar
 * la redistribución de pesos— en lugar de envenenar el resultado.
 */
function sanitize(sources: ScoreSources): ScoreSources {
  const clean = { ...sources } as Record<string, unknown>;
  for (const [key, value] of Object.entries(clean)) {
    if (typeof value === 'number' && !Number.isFinite(value)) clean[key] = null;
  }
  return clean as unknown as ScoreSources;
}

export function computeOpportunityScore(rawSources: ScoreSources): OpportunityScore {
  const sources = sanitize(rawSources);

  const drafts = [
    blockCiclo(sources),
    blockTecnico(sources),
    blockSentimiento(sources),
    blockDerivados(sources),
    blockLiquidez(sources),
    blockRed(sources),
    blockRiesgo(sources),
  ];

  // Nota de cada bloque = media simple de sus componentes válidos.
  const scored = drafts.map((d) => {
    const parts = d.parts.filter((p) => Number.isFinite(p.value));
    const score =
      parts.length === 0
        ? null
        : Math.round(parts.reduce((acc, p) => acc + p.value, 0) / parts.length);
    return { draft: d, score };
  });

  const withData = scored.filter((b) => b.score != null);
  const nominalAvailable = withData.reduce((acc, b) => acc + b.draft.weight, 0);

  // Redistribución: el peso de los bloques sin datos se reparte entre los que
  // sí lo tienen, en proporción a su peso nominal.
  const factor = nominalAvailable > 0 ? 100 / nominalAvailable : 0;

  const bloques: ScoreBlock[] = scored.map(({ draft, score }) => ({
    id: draft.id,
    label: draft.label,
    score,
    weight: draft.weight,
    effectiveWeight: score == null ? 0 : Number((draft.weight * factor).toFixed(1)),
    inputs: draft.inputs,
    explanation: score == null ? 'Sin datos suficientes de esta fuente.' : draft.explain(score),
    updatedAt: sources.observedAt?.[draft.id] ?? null,
  }));

  const total =
    nominalAvailable > 0
      ? Math.round(
          withData.reduce((acc, b) => acc + b.score! * b.draft.weight, 0) / nominalAvailable,
        )
      : 50;

  const score = clamp(total);
  const cobertura = Math.round(nominalAvailable);
  const confianza: Confidence = cobertura >= 85 ? 'alta' : cobertura >= 60 ? 'media' : 'baja';

  // Motivos: los bloques que más se desvían de la neutralidad, ponderados.
  const desviaciones = bloques
    .filter((b) => b.score != null)
    .map((b) => ({ b, impacto: (b.score! - 50) * (b.effectiveWeight / 100) }))
    .sort((x, y) => Math.abs(y.impacto) - Math.abs(x.impacto));

  // Solo los bloques que se inclinan con claridad, los que se explican a favor
  // (65 o más) o en contra (menos de 40): uno que se queda en la zona neutra
  // salía en «Qué aumenta el riesgo» diciendo que todo «se mantiene sin grandes
  // cambios».
  const suben = desviaciones
    .filter((d) => d.impacto > 1 && d.b.score! >= 65)
    .slice(0, 3)
    .map((d) => `${d.b.label}: ${d.b.explanation}`);
  const bajan = desviaciones
    .filter((d) => d.impacto < -1 && d.b.score! < 40)
    .slice(0, 3)
    .map((d) => `${d.b.label}: ${d.b.explanation}`);

  return {
    score,
    etiqueta: scoreLabel(score),
    resumen: scoreSummary(score, confianza),
    confianza,
    cobertura,
    bloquesDisponibles: withData.length,
    bloquesTotales: drafts.length,
    faltantes: bloques.filter((b) => b.score == null).map((b) => b.label),
    bloques,
    suben,
    bajan,
  };
}

export function scoreLabel(score: number): string {
  if (score >= 80) return 'Contexto muy favorable';
  if (score >= 65) return 'Contexto favorable';
  if (score >= 50) return 'Contexto equilibrado';
  if (score >= 35) return 'Contexto exigente';
  return 'Contexto de riesgo elevado';
}

function scoreSummary(score: number, confianza: Confidence): string {
  const base =
    score >= 80
      ? 'La mayoría de los bloques apuntan a una zona históricamente favorable: precio lejos de máximos, sentimiento deprimido y poco apalancamiento acumulado.'
      : score >= 65
        ? 'Varios bloques apuntan a una zona de valor, aunque no todos acompañan.'
        : score >= 50
          ? 'El balance entre bloques está equilibrado, sin extremos claros en ninguna dirección.'
          : score >= 35
            ? 'Varios bloques muestran tensión: conviene prudencia con el riesgo asumido.'
            : 'Predominan las señales de riesgo: precio cerca de máximos, sentimiento eufórico o apalancamiento elevado.';

  if (confianza === 'baja') {
    return `${base} Atención: faltan fuentes y la confianza del cálculo es baja.`;
  }
  if (confianza === 'media') {
    return `${base} Alguna fuente no está disponible, así que la confianza es media.`;
  }
  return base;
}

/**
 * Lectura de riesgo de un score (o de la nota de un bloque), la que ve el
 * usuario: 0 = contexto más favorable, sin riesgo; 100 = riesgo máximo. Se
 * convierte solo al mostrarlo, así que los días ya guardados no se tocan.
 */
export function riesgoDe(score: number): number {
  return 100 - score;
}

/** Color de un score de oportunidad: azul si es muy favorable, rojo si hay riesgo. */
export function scoreColor(score: number): string {
  if (score >= 80) return '#3b82f6';
  if (score >= 65) return '#22c55e';
  if (score >= 50) return '#84cc16';
  if (score >= 35) return '#f59e0b';
  return '#ef4444';
}
