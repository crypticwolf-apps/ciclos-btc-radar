import { describe, expect, it, vi } from 'vitest';

const fetchText = vi.fn();
const fetchJson = vi.fn();
vi.mock('../http.js', () => ({
  fetchText: (...a: unknown[]) => fetchText(...a),
  fetchJson: (...a: unknown[]) => fetchJson(...a),
}));
vi.mock('../cache.js', () => ({
  swr: async (_k: string, _t: unknown, load: () => Promise<unknown>) => ({ value: await load(), status: 'live', storedAt: 0 }),
}));
let altura = 925_000;
vi.mock('./mempool.js', () => ({ getHalvingProgress: async () => ({ data: { blockHeight: altura } }) }));

const { getHalvingFacts, halvingsPendientes, recompensaTras } = await import('./halvingFacts.js');
const { HALVING_FACTS, halvingTiming } = await import('../../../src/lib/indicators.js');

describe('halvings descubiertos solos', () => {
  it('sabe qué halvings ha pasado ya la cadena', () => {
    expect(halvingsPendientes(925_000, HALVING_FACTS)).toEqual([]);
    expect(halvingsPendientes(1_050_000, HALVING_FACTS)).toEqual([1_050_000]);
    expect(halvingsPendientes(1_260_100, HALVING_FACTS)).toEqual([1_050_000, 1_260_000]);
    expect(recompensaTras(5)).toBe('1,5625 BTC');
  });

  it('antes del de 2028, los de la tabla y sin pedir nada', async () => {
    const facts = await getHalvingFacts();
    expect(facts.map((f) => f.year)).toEqual(['2012', '2016', '2020', '2024']);
    expect(fetchText).not.toHaveBeenCalled();
  });

  it('pasado el bloque 1.050.000, añade el halving con la hora real de su bloque', async () => {
    altura = 1_050_321;
    fetchText.mockResolvedValue('0'.repeat(63) + 'a');
    fetchJson.mockResolvedValue({ timestamp: Date.parse('2028-04-11T09:30:00Z') / 1000 });
    const facts = await getHalvingFacts();
    expect(facts[facts.length - 1]).toEqual({ year: '2028', at: '2028-04-11T09:30:00Z', block: 1_050_000, reward: '1,5625 BTC' });
    expect(fetchText).toHaveBeenCalledWith('https://mempool.space/api/block-height/1050000', expect.anything());
    // Y el ciclo pasa a contar desde él.
    expect(halvingTiming(Date.parse('2028-05-11T09:30:00Z')).daysSinceLast).toBe(30);
  });
});
