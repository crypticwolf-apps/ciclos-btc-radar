import { describe, expect, it } from 'vitest';
import { leerLiquidacionesOkx } from './derivatives.js';

describe('leerLiquidacionesOkx', () => {
  it('pasa contratos a dólares (0,01 BTC por contrato) y marca qué lado se liquidó', () => {
    const r = leerLiquidacionesOkx({
      code: '0',
      data: [
        {
          instId: 'BTC-USDT-SWAP',
          details: [
            { side: 'sell', posSide: 'long', sz: '150', bkPx: '45000', ts: '1764900000000' },
            { side: 'buy', posSide: 'short', sz: '20', bkPx: '46000', ts: '1764900060000' },
            { side: 'sell', posSide: 'net', sz: '10', bkPx: '44000', ts: '1764899000000' },
          ],
        },
      ],
    });
    expect(r).toEqual([
      { side: 'BUY', price: 46000, valueUsd: 9200, at: 1764900060000 },
      { side: 'SELL', price: 45000, valueUsd: 67500, at: 1764900000000 },
      { side: 'SELL', price: 44000, valueUsd: 4400, at: 1764899000000 },
    ]);
  });

  it('descarta otros contratos, datos rotos y respuestas con error', () => {
    expect(leerLiquidacionesOkx({ code: '50011', data: [] })).toEqual([]);
    expect(
      leerLiquidacionesOkx({
        code: '0',
        data: [
          { instId: 'BTC-USDT-250627', details: [{ posSide: 'long', sz: '1', bkPx: '45000', ts: '1' }] },
          { instId: 'BTC-USDT-SWAP', details: [{ posSide: 'long', sz: 'x', bkPx: '45000', ts: '1' }, { posSide: 'long', sz: '1', bkPx: '0', ts: '1' }] },
        ],
      }),
    ).toEqual([]);
  });
});
