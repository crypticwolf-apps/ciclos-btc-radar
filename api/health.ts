import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  preflight,
  sendOk,
  sendError,
  errorMessage,
  nowUtc,
  type SourceMeta,
  type ProviderResult,
} from './_lib/respond.js';
import { rateLimited } from './_lib/guard.js';
import { sharedCacheConfig } from './_lib/cache.js';
import { getMarketSummary, getGlobal } from './_lib/providers/coingecko.js';
import { getTechnicalIndicators } from './_lib/providers/technicals.js';
import { getFearGreed } from './_lib/providers/alternativeme.js';
import { getCycleOnchain } from './_lib/providers/coinmetrics.js';
import { getStablecoinLiquidity } from './_lib/providers/defillama.js';
import { getHalvingProgress, getNetworkStrength } from './_lib/providers/mempool.js';
import { getHalvingHistory } from './_lib/providers/halvings.js';
import { getDerivatives } from './_lib/providers/derivatives.js';
import { getOrderBookPressure } from './_lib/providers/orderbook.js';
import { getMacro, macroConfigured } from './_lib/providers/fred.js';
import { probarOficial } from './_lib/providers/macroOficial.js';
import { getSpotPrices } from './_lib/providers/spotPrices.js';
import { getPhaseHistory } from './_lib/providers/phaseHistory.js';
import { getBreadthHistory } from './_lib/providers/altseasonHistory.js';
import { getCategories } from './_lib/providers/categories.js';

// =============================================================================
// /api/health → "Estado de fuentes": prueba cada proveedor y reporta estado,
// última respuesta válida y latencia. Alimenta el panel de diagnóstico.
// =============================================================================

interface ProbeResult {
  provider: string;
  label: string;
  status: SourceMeta['status'];
  fetchedAt: string | null;
  latencyMs: number;
  note?: string;
}

async function probe(
  label: string,
  provider: string,
  fn: () => Promise<ProviderResult<unknown>>,
): Promise<ProbeResult> {
  const start = Date.now();
  try {
    const r = await fn();
    return {
      provider: r.meta.provider,
      label,
      status: r.meta.status,
      fetchedAt: r.meta.fetchedAt,
      latencyMs: Date.now() - start,
      note: r.meta.note,
    };
  } catch (err) {
    return {
      provider,
      label,
      status: 'unavailable',
      fetchedAt: null,
      latencyMs: Date.now() - start,
      note: errorMessage(err),
    };
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (preflight(req, res)) return;
  if (rateLimited(req, res, 30)) return;

  try {
    const probes = await Promise.all([
      probe('Precio BTC', 'coingecko', getMarketSummary),
      probe('Mercado global', 'coingecko:global', getGlobal),
      probe('Técnicos (Coin Metrics)', 'coinmetrics:technicals', getTechnicalIndicators),
      probe('Miedo y codicia (alternative.me)', 'alternative.me', getFearGreed),
      probe('Ciclo on-chain (Coin Metrics)', 'coinmetrics', getCycleOnchain),
      probe('Liquidez stablecoins (DefiLlama)', 'defillama', getStablecoinLiquidity),
      probe('Altura de bloque y halving', 'mempool.space', getHalvingProgress),
      probe('Hashrate y dificultad', 'mempool.space:hashrate', getNetworkStrength),
      probe('Histórico de halvings', 'halvings', getHalvingHistory),
      probe('Derivados (perpetuos)', 'derivados', getDerivatives),
      probe('Libro de órdenes', 'libro-de-ordenes', getOrderBookPressure),
      probe('Macro (FRED)', 'fred', getMacro),
      probe('Macro oficial: IPC, empleo, PPI (BLS)', 'bls', () => probarOficial('bls')),
      probe('Macro oficial: PIB, inflación PCE (BEA)', 'bea', () => probarOficial('bea')),
      probe('Precios al contado (ranking en vivo)', 'precios', () => getSpotPrices()),
      probe('Fase del ciclo desde 2018', 'fase:historico', getPhaseHistory),
      probe('Amplitud de altcoins desde 2017 (Coin Metrics)', 'coinmetrics:altcoins', getBreadthHistory),
      probe('Categorías de altcoins (CoinGecko)', 'coingecko:categorias', getCategories),
    ]);

    const summary = {
      checkedAt: nowUtc(),
      macroConfigured: macroConfigured(),
      sharedCache: sharedCacheConfig() != null,
      healthy: probes.filter((p) => p.status === 'live' || p.status === 'cached').length,
      total: probes.length,
      providers: probes,
    };
    sendOk(res, summary, [], 30);
  } catch (err) {
    sendError(res, 500, errorMessage(err));
  }
}
