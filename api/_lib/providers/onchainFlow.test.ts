import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// La red y la caché se falsean: se prueba qué fuente se elige y cómo se alinea.
const fetchJson = vi.fn();
vi.mock('../http.js', () => ({ fetchJson: (...args: unknown[]) => fetchJson(...args) }));
vi.mock('../cache.js', () => ({
  swr: async (_k: string, _t: unknown, load: () => Promise<unknown>) => ({ value: await load(), status: 'live', storedAt: 0 }),
}));
const getDailyMetrics = vi.fn();
vi.mock('./coinmetrics.js', () => ({ getDailyMetrics: (...a: unknown[]) => getDailyMetrics(...a) }));
const getPriceHistory = vi.fn();
vi.mock('./coingecko.js', () => ({ getPriceHistory: (...a: unknown[]) => getPriceHistory(...a) }));

const { getOnchainFlow } = await import('./onchainFlow.js');

const DAY = 86_400_000;
const HOY = Date.parse('2026-12-23T12:00:00Z');
const dia = (n: number) => Date.parse('2026-12-23T00:00:00Z') - n * DAY;

/** Serie de Blockchain.com ({x en segundos, y}) que acaba hace `retraso` días. */
const chart = (retraso: number) => ({
  values: Array.from({ length: 100 }, (_, i) => ({ x: (dia(retraso) - (99 - i) * DAY) / 1000, y: 1000 + i })),
});
/** Serie de Coin Metrics ({t en ms, y}) que acaba hace `retraso` días. */
const serie = (retraso: number) =>
  Array.from({ length: 130 }, (_, i) => ({ t: dia(retraso) - (129 - i) * DAY, y: 500 + i }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  fetchJson.mockReset();
  getDailyMetrics.mockReset();
  // Un cierre al día del último año: el precio de cada día es su número de día.
  getPriceHistory.mockResolvedValue({
    data: Array.from({ length: 365 }, (_, i) => ({ t: dia(364 - i), price: 40_000 + i * 10 })),
  });
});
afterEach(() => vi.useRealTimers());

describe('getOnchainFlow', () => {
  it('con Blockchain.com al día, se queda con ella aunque Coin Metrics también lo esté', async () => {
    fetchJson.mockResolvedValue(chart(1));
    getDailyMetrics.mockResolvedValue({ FlowOutExUSD: serie(1), AdrActCnt: serie(1) });
    const r = await getOnchainFlow();
    expect(r.data.source).toBe('blockchain.com:flow');
    expect(r.data.observedAt.slice(0, 10)).toBe('2026-12-22');
  });

  it('si Blockchain.com va semanas atrás, usa Coin Metrics, que está al día', async () => {
    fetchJson.mockResolvedValue(chart(15));
    getDailyMetrics.mockResolvedValue({ FlowOutExUSD: serie(1), AdrActCnt: serie(1) });
    const r = await getOnchainFlow();
    expect(r.data.source).toBe('coinmetrics:flow');
    expect(r.data.observedAt.slice(0, 10)).toBe('2026-12-22');
  });

  it('si las dos van atrás, la más reciente; y el precio es el de su mismo día', async () => {
    fetchJson.mockResolvedValue(chart(15));
    getDailyMetrics.mockResolvedValue({ FlowOutExUSD: serie(9), AdrActCnt: serie(9) });
    const r = await getOnchainFlow();
    expect(r.data.source).toBe('coinmetrics:flow');
    expect(r.data.observedAt.slice(0, 10)).toBe('2026-12-14');
    // El último punto lleva el cierre del 14 de diciembre (hace 9 días), no el de hoy.
    const ultimo = r.data.timeline[r.data.timeline.length - 1]!;
    expect(ultimo.priceK).toBe(Number(((40_000 + (364 - 9) * 10) / 1000).toFixed(1)));
  });

  it('si Coin Metrics no responde, sigue con Blockchain.com aunque vaya atrás', async () => {
    fetchJson.mockResolvedValue(chart(15));
    getDailyMetrics.mockRejectedValue(new Error('caído'));
    const r = await getOnchainFlow();
    expect(r.data.source).toBe('blockchain.com:flow');
    expect(r.data.observedAt.slice(0, 10)).toBe('2026-12-08');
  });
});
