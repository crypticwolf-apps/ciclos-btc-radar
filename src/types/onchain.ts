// Tipos del bloque on-chain y de red (/api/onchain, /api/network).
// Espejo de api/_lib/providers/{coinmetrics,defillama,mempool}.

export interface OnchainMetric {
  id: string;
  label: string;
  value: number;
  unit: string;
  changePct: number | null;
  observedAt: string;
}

export interface OnchainActivity {
  metrics: OnchainMetric[];
}

/** Métricas de valoración del ciclo (Coin Metrics, frecuencia diaria). */
export interface CycleOnchainPoint {
  t: number;
  mvrv: number;
  nupl: number;
}

export interface CycleOnchain {
  mvrv: number;
  nupl: number;
  realizedCapUsd: number;
  marketCapUsd: number;
  puell: number | null;
  /** Cuantiles 0, 5, …, 100 % del MVRV de los últimos cuatro años. */
  mvrvCuantiles4a?: number[] | null;
  observedAt: string;
  history: CycleOnchainPoint[];
}

/** Divergencia on-chain ballenas/retail (Blockchain.com, frecuencia diaria). */
export interface WhaleFlowPoint {
  period: string;
  whaleIndex: number;
  retailIndex: number;
  priceK: number;
  current: boolean;
}

export interface OnchainFlow {
  timeline: WhaleFlowPoint[];
  recentWhaleChange: number;
  recentRetailChange: number;
  recentPriceChange: number;
  weeks: number;
  observedAt: string;
  /** Proveedor que sirvió las series (ausente en respuestas antiguas). */
  source?: string;
}

/** Liquidez en stablecoins (DefiLlama, frecuencia diaria). */
export interface StablecoinAsset {
  symbol: string;
  name: string;
  circulatingUsd: number;
  change7dPct: number | null;
  change30dPct: number | null;
}

export interface StablecoinLiquidity {
  totalUsd: number;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  trend: 'expansion' | 'contraccion' | 'estable';
  top: StablecoinAsset[];
  observedAt: string;
}

/**
 * Un ciclo de halving, con los precios derivados de la serie diaria real.
 * `cycleLow` es el fondo del bajista PREVIO y `cyclePeak` el techo de los 18
 * meses POSTERIORES: por eso ambos viajan con su fecha.
 */
export interface HalvingRecord {
  year: string;
  at: string;
  block: number;
  reward: string;
  cycleLow: number | null;
  cycleLowDate: string | null;
  priceAtHalving: number | null;
  cyclePeak: number | null;
  cyclePeakDate: string | null;
  lowToPeakPct: number | null;
  cycleOpen: boolean;
  /** Ciclo que se vive ahora (suelo provisional, halving estimado). */
  current: boolean;
  /** La fecha del halving es una estimación por altura de bloque. */
  halvingEstimated: boolean;
  /** Cómo iba el ciclo a los mismos días de su halving que el actual. */
  sameDay: {
    days: number;
    date: string;
    price: number;
    fromHalvingPct: number | null;
    fromPeakPct: number | null;
  } | null;
}

export interface HalvingProgress {
  blockHeight: number;
  lastHalvingBlock: number;
  nextHalvingBlock: number;
  blocksRemaining: number;
  progress: number;
  estimatedDaysRemaining: number;
  estimatedDate: string;
  /** Minutos por bloque de la estimación (falta en respuestas anteriores). */
  minutesPerBlock?: number;
}

export interface RecommendedFees {
  fastestFee: number;
  halfHourFee: number;
  hourFee: number;
  economyFee: number;
  minimumFee: number;
}

/** Congestión actual de la red. */
export interface MempoolState {
  pendingTx: number;
  vsizeMb: number;
  totalFeeBtc: number;
  blocksToClear: number;
}

/** Seguridad de la red y próximo reajuste de dificultad. */
export interface NetworkStrength {
  hashrateEhs: number;
  difficultyT: number;
  retargetProgressPct: number;
  nextAdjustmentPct: number;
  blocksToRetarget: number;
  retargetDate: string;
  avgBlockMinutes: number;
}

export interface LatestBlock {
  height: number;
  minedAt: string;
  txCount: number;
  sizeMb: number;
}

export interface OnchainResponse {
  cycle: CycleOnchain | null;
  activity: OnchainActivity | null;
  liquidity: StablecoinLiquidity | null;
  halving: HalvingProgress | null;
}

export interface NetworkResponse {
  fees: RecommendedFees | null;
  mempool: MempoolState | null;
  strength: NetworkStrength | null;
  latestBlock: LatestBlock | null;
  halving: HalvingProgress | null;
}
