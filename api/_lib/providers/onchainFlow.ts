import { z } from 'zod';
import { fetchJson } from '../http.js';
import { swr } from '../cache.js';
import { metaFromCache, type ProviderResult } from '../respond.js';
import { getPriceHistory } from './coingecko.js';
import { getDailyMetrics } from './coinmetrics.js';

// =============================================================================
// Proveedor: divergencia on-chain "smart money" (real, gratis, sin clave).
//
// El balance LITERAL de ballenas frente a minoristas solo lo venden APIs de
// pago (Glassnode, Santiment…). Aquí se usa un PROXY honesto con dos series
// públicas de Blockchain.com, y se dice que es un proxy:
//
//   estimated-transaction-volume-usd  → valor movido on-chain, dominado por las
//       transferencias grandes (instituciones/ballenas). Media móvil de 30 d.
//   n-unique-addresses                → nº de direcciones activas al día, proxy
//       de la amplitud de participación del retail. Media móvil de 14 d.
//
// Antes esto se pedía DESDE EL NAVEGADOR con un flag de build (VITE_LIVE_DATA);
// al no estar ese flag en producción, la sección caía a datos simulados. Ahora
// se calcula en el servidor, con cache, igual que el resto de bloques.
//
// RESPALDO: Coin Metrics. El valor movido on-chain (TxTfrValAdjUSD) no es
// gratuito allí, así que la línea de las ballenas pasa a ser el valor que SALE
// de los exchanges (FlowOutExUSD): retiradas a custodia propia, dominadas
// también por movimientos grandes. La tarjeta dice cuál de las dos enseña.
// Llegan en crudo, así que la media móvil —que Blockchain.com aplica en el
// servidor— se calcula aquí para que ambas vías suavicen igual.
// =============================================================================

const WEEKS = 14; // ventana amplia: deja margen para las medias móviles
const POINTS = 6; // puntos de la línea de divergencia
const STEP_DAYS = 7; // un punto por semana

const ChartSchema = z.object({
  values: z.array(z.object({ x: z.number(), y: z.number() })),
});

/**
 * Un dato on-chain con más de tres días ya no describe «ahora». Blockchain.com
 * a veces se queda atrás semanas (en diciembre de 2026 iba quince días tarde)
 * y Coin Metrics publica con un día: se usa la fuente más reciente.
 */
const MAX_RETRASO_MS = 3 * 86_400_000;

const VOLUME_AVG_DAYS = 30; // suavizado del volumen movido
const ADDRESS_AVG_DAYS = 14; // suavizado de las direcciones activas

const chartUrl = (id: string, rollingAverage: string) =>
  `https://api.blockchain.info/charts/${id}` +
  `?timespan=${WEEKS}weeks&rollingAverage=${rollingAverage}&format=json&cors=true`;

/** Las dos series del proxy, ya suavizadas y en orden ascendente. */
interface FlowInputs {
  /** Valor movido on-chain en USD (Blockchain.com) o que sale de los exchanges (Coin Metrics). */
  volume: { x: number; y: number }[];
  /** Direcciones activas por día. */
  addresses: { x: number; y: number }[];
}

/** Media móvil simple; los primeros puntos usan la ventana disponible. */
function rollingMean(points: { x: number; y: number }[], window: number): { x: number; y: number }[] {
  return points.map((point, i) => {
    const from = Math.max(0, i - window + 1);
    const slice = points.slice(from, i + 1);
    const sum = slice.reduce((acc, p) => acc + p.y, 0);
    return { x: point.x, y: sum / slice.length };
  });
}

async function fromBlockchainCom(): Promise<FlowInputs> {
  const [volRaw, addrRaw] = await Promise.all([
    fetchJson<unknown>(chartUrl('estimated-transaction-volume-usd', `${VOLUME_AVG_DAYS}days`), {
      provider: 'blockchain.com:volume',
      timeoutMs: 12_000,
    }),
    fetchJson<unknown>(chartUrl('n-unique-addresses', `${ADDRESS_AVG_DAYS}days`), {
      provider: 'blockchain.com:addresses',
      timeoutMs: 12_000,
    }),
  ]);
  return {
    volume: ChartSchema.parse(volRaw).values,
    addresses: ChartSchema.parse(addrRaw).values,
  };
}

async function fromCoinMetrics(): Promise<FlowInputs> {
  // Se piden días de más para que la media móvil de 30 d arranque completa.
  const startMs = Date.now() - (WEEKS * 7 + VOLUME_AVG_DAYS) * 86_400_000;
  const series = await getDailyMetrics(
    ['FlowOutExUSD', 'AdrActCnt'],
    new Date(startMs).toISOString().slice(0, 10),
  );
  const toChart = (points: { t: number; y: number }[]) =>
    points.map((p) => ({ x: Math.round(p.t / 1000), y: p.y }));
  return {
    volume: rollingMean(toChart(series.FlowOutExUSD!), VOLUME_AVG_DAYS),
    addresses: rollingMean(toChart(series.AdrActCnt!), ADDRESS_AVG_DAYS),
  };
}

/** Día del último dato de las dos series (el más antiguo de los dos), en ms. */
function ultimoDia(i: FlowInputs): number {
  const v = i.volume[i.volume.length - 1];
  const a = i.addresses[i.addresses.length - 1];
  if (!v || !a) throw new Error('series on-chain vacías');
  return Math.min(v.x, a.x) * 1000;
}

/** Toma `count` muestras del final del array, espaciadas `step` posiciones. */
function tailSamples<T>(arr: T[], count: number, step: number): T[] {
  const out: T[] = [];
  for (let i = arr.length - 1; i >= 0 && out.length < count; i -= step) out.unshift(arr[i]!);
  return out;
}

/** Indexa una serie a base 100 en su primer valor. */
function indexTo100(values: number[]): number[] {
  const base = values[0] || 1;
  return values.map((v) => Math.round((v / base) * 100));
}

export interface WhaleFlowPoint {
  period: string;
  /** Volumen on-chain indexado a base 100 (proxy de actividad de ballenas). */
  whaleIndex: number;
  /** Direcciones activas indexadas a base 100 (proxy de amplitud del retail). */
  retailIndex: number;
  /** Precio en miles de dólares en ese punto. */
  priceK: number;
  current: boolean;
}

export interface OnchainFlow {
  timeline: WhaleFlowPoint[];
  /** Variación del índice de ballenas en la ventana (puntos base 100). */
  recentWhaleChange: number;
  recentRetailChange: number;
  /** Variación del precio en la ventana, en %. */
  recentPriceChange: number;
  weeks: number;
  observedAt: string;
  /** Proveedor que sirvió las series, para poder atribuirlo. */
  source: string;
}

export async function getOnchainFlow(): Promise<ProviderResult<OnchainFlow>> {
  // Las series son diarias, pero se revisa cada hora para coger el día nuevo
  // poco después de que se publique. Ventana stale amplia por si la fuente cae.
  const r = await swr('onchain:flow', { ttlMs: 60 * 60_000, staleMs: 48 * 60 * 60_000 }, async () => {
    const errors: string[] = [];
    // Las dos fuentes a la vez: una detrás de otra, con Blockchain.com atrasada,
    // la primera carga pasaba de los 6 s que el panel da a cada fuente. Se
    // queda Blockchain.com si está al día; si no, la más reciente.
    const fuentes = [
      { source: 'blockchain.com:flow', run: fromBlockchainCom },
      { source: 'coinmetrics:flow', run: fromCoinMetrics },
    ];
    const resultados = await Promise.allSettled(fuentes.map((f) => f.run()));
    let elegida: { inputs: FlowInputs; source: string; hasta: number } | null = null;
    for (const [i, r] of resultados.entries()) {
      const source = fuentes[i]!.source;
      if (r.status === 'rejected') {
        errors.push(`${source}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
        continue;
      }
      let hasta: number;
      try {
        hasta = ultimoDia(r.value);
      } catch (err) {
        errors.push(`${source}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      const alDia = Date.now() - hasta <= MAX_RETRASO_MS;
      const elegidaAlDia = elegida != null && Date.now() - elegida.hasta <= MAX_RETRASO_MS;
      // La primera al día gana; entre atrasadas, la más reciente.
      if (!elegida || (!elegidaAlDia && (alDia || hasta > elegida.hasta))) elegida = { inputs: r.value, source, hasta };
    }
    if (!elegida) throw new Error(`Sin series on-chain (${errors.join(' · ')})`);
    const { inputs, source, hasta } = elegida;

    // Las dos series cortadas en el mismo día, para que cada muestra semanal
    // de una caiga el mismo día que la de la otra.
    const vol = inputs.volume.filter((p) => p.x * 1000 <= hasta);
    const addr = inputs.addresses.filter((p) => p.x * 1000 <= hasta);
    if (vol.length === 0 || addr.length === 0) throw new Error('series on-chain vacías');

    const volSamples = tailSamples(vol, POINTS, STEP_DAYS).map((v) => v.y);
    const addrSamples = tailSamples(addr, POINTS, STEP_DAYS).map((v) => v.y);

    // Precio alineado con la misma cadencia semanal. Si el histórico falla, el
    // gráfico se queda sin precio pero la divergencia (lo importante) se mantiene.
    let priceSamples: number[] = [];
    try {
      const hist = await getPriceHistory('365');
      // Hasta el día del último dato on-chain, no hasta hoy: si la serie va un
      // día (o varios) por detrás, cada punto compara precio y actividad del
      // mismo día.
      const closes = hist.data.filter((p) => p.t < hasta + 86_400_000).map((p) => p.price);
      if (closes.length >= POINTS * STEP_DAYS) {
        priceSamples = tailSamples(closes, POINTS, STEP_DAYS);
      }
    } catch {
      /* sin precio: se rellena con 0 y el gráfico oculta esa serie */
    }

    const len = Math.min(
      volSamples.length,
      addrSamples.length,
      priceSamples.length || volSamples.length,
    );
    const whaleIdx = indexTo100(volSamples.slice(-len));
    const retailIdx = indexTo100(addrSamples.slice(-len));
    const prices = priceSamples.length ? priceSamples.slice(-len) : new Array(len).fill(0);

    const timeline: WhaleFlowPoint[] = prices.map((p, i) => ({
      period: i === len - 1 ? 'Actual' : `-${len - 1 - i} sem`,
      whaleIndex: whaleIdx[i]!,
      retailIndex: retailIdx[i]!,
      priceK: p > 0 ? Number((p / 1000).toFixed(1)) : 0,
      current: i === len - 1,
    }));

    const firstPrice = prices[0] || 0;
    const lastPrice = prices[len - 1] || 0;

    return {
      timeline,
      recentWhaleChange: whaleIdx[len - 1]! - whaleIdx[0]!,
      recentRetailChange: retailIdx[len - 1]! - retailIdx[0]!,
      recentPriceChange:
        firstPrice > 0 ? Math.round(((lastPrice - firstPrice) / firstPrice) * 100) : 0,
      weeks: len,
      observedAt: new Date(hasta).toISOString(),
      source,
    } satisfies OnchainFlow;
  });

  return {
    data: r.value,
    meta: metaFromCache(r.value.source, r.status, r.storedAt, {
      observedAt: r.value.observedAt,
    }),
  };
}
