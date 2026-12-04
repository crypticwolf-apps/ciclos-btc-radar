import { describe, expect, it } from 'vitest';
import { fechaBea, leerBea, leerBls, leerLoteBls } from './macroOficial.js';

describe('lector del BLS', () => {
  it('se queda con los meses, ordenados, y descarta la media anual y los huecos', () => {
    const raw = {
      status: 'REQUEST_SUCCEEDED',
      Results: {
        series: [
          {
            seriesID: 'CES0000000001',
            data: [
              { year: '2026', period: 'M10', value: '159,420' },
              { year: '2026', period: 'M09', value: '159400' },
              { year: '2025', period: 'M13', value: '158000' },
              { year: '2026', period: 'M08', value: '-' },
            ],
          },
        ],
      },
    };
    expect(leerBls(raw, 'CES0000000001')).toEqual([
      { date: '2026-09-01', value: 159_400 },
      { date: '2026-10-01', value: 159_420 },
    ]);
  });

  it('un error del BLS o una serie vacía no pasan por buenos', () => {
    expect(() => leerBls({ status: 'REQUEST_NOT_PROCESSED', message: ['daily threshold'] }, 'X')).toThrow(/daily threshold/);
    expect(() =>
      leerBls({ status: 'REQUEST_SUCCEEDED', message: ['Series does not exist'], Results: { series: [{ seriesID: 'X', data: [] }] } }, 'X'),
    ).toThrow(/sin datos/);
  });
});

describe('lector del BEA', () => {
  it('convierte los periodos mensuales y trimestrales a fecha', () => {
    expect(fechaBea('2026M09')).toBe('2026-09-01');
    expect(fechaBea('2026Q3')).toBe('2026-07-01');
    expect(fechaBea('2026Q1')).toBe('2026-01-01');
    expect(fechaBea('2026')).toBeNull();
  });

  it('busca la fila por su nombre, no por el número de línea', () => {
    const fila = (LineNumber: string, LineDescription: string, TimePeriod: string, DataValue: string) => ({
      TableName: 'T20804',
      LineNumber,
      LineDescription,
      TimePeriod,
      DataValue,
    });
    const raw = {
      BEAAPI: {
        Results: {
          Data: [
            fila('1', 'Personal consumption expenditures (PCE)', '2026M09', '127.1'),
            fila('25', 'PCE excluding food and energy', '2026M09', '126.802'),
            fila('25', 'PCE excluding food and energy', '2026M08', '126.501'),
            fila('26', 'PCE excluding food and energy, goods', '2026M09', '1,001.5'),
          ],
        },
      },
    };
    expect(leerBea(raw, /^PCE excluding food and energy$/i, 'T20804')).toEqual([
      { date: '2026-08-01', value: 126.501 },
      { date: '2026-09-01', value: 126.802 },
    ]);
  });

  it('un error del BEA (clave mala, tabla que no existe) se dice', () => {
    expect(() => leerBea({ BEAAPI: { Error: { APIErrorDescription: 'Invalid API UserId' } } }, /x/, 'T1')).toThrow(/Invalid API UserId/);
    expect(() => leerBea({ BEAAPI: { Results: { Error: { APIErrorDescription: 'No data' } } } }, /x/, 'T1')).toThrow(/No data/);
    expect(() => leerBea({ BEAAPI: { Results: { Data: [] } } }, /x/, 'T1')).toThrow(/fila buscada/);
  });
});

describe('lote del BLS', () => {
  it('reparte cada serie y deja fuera la que viene sin datos', () => {
    const raw = {
      status: 'REQUEST_SUCCEEDED',
      Results: {
        series: [
          { seriesID: 'A', data: [{ year: '2026', period: 'M02', value: '2' }, { year: '2026', period: 'M01', value: '1,000' }] },
          { seriesID: 'B', data: [] },
        ],
      },
    };
    expect(leerLoteBls(raw, ['A', 'B', 'C'])).toEqual({
      A: [
        { date: '2026-01-01', value: 1000 },
        { date: '2026-02-01', value: 2 },
      ],
    });
  });

  it('si el BLS rechaza la consulta, falla entera (y todas pasan a FRED)', () => {
    expect(() => leerLoteBls({ status: 'REQUEST_NOT_PROCESSED', message: ['daily threshold'] }, ['A'])).toThrow(/daily threshold/);
  });
});
