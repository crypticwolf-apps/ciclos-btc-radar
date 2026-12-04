import { describe, expect, it } from 'vitest';
import { conHoy, snapshotHace, type DailySnapshot } from './snapshot';

const dia = (day: string, score: number) => ({ day, score }) as DailySnapshot;

describe('score de hace N días', () => {
  const days = [dia('2026-10-01', 40), dia('2026-10-05', 45), dia('2026-10-09', 50), dia('2026-10-16', 62)];

  it('el de hace 7 días exactos, o el más cercano anterior', () => {
    expect(snapshotHace(days, 7)?.score).toBe(50); // 9 de octubre
    expect(snapshotHace(days, 10)?.score).toBe(45); // no hay del 6: el del 5
  });

  it('sin histórico suficiente, nada', () => {
    expect(snapshotHace(days, 30)).toBeNull();
    expect(snapshotHace([], 7)).toBeNull();
  });
});

describe('el histórico con el dato de ahora como hoy', () => {
  const ahora = { score: 70, confianza: 'alta' as const, cobertura: 100, fase: 'euforia' as const };
  const now = new Date('2026-10-16T15:00:00Z');

  it('sustituye al punto de hoy si ya estaba guardado', () => {
    const days = [dia('2026-10-09', 50), dia('2026-10-16', 62)];
    const r = conHoy(days, ahora, now);
    expect(r).toHaveLength(2);
    expect(r[1]).toMatchObject({ day: '2026-10-16', score: 70, fase: 'euforia' });
  });

  it('lo añade si el último guardado es de otro día', () => {
    const days = [dia('2026-10-08', 50), dia('2026-10-15', 62)];
    const r = conHoy(days, ahora, now);
    expect(r.map((d) => d.day)).toEqual(['2026-10-08', '2026-10-15', '2026-10-16']);
    // Y los cambios a 7 días se cuentan desde hoy, igual que en el termómetro.
    expect(snapshotHace(r, 7)?.score).toBe(50);
  });

  it('con el reloj atrasado no toca el histórico', () => {
    const days = [dia('2026-10-17', 62)];
    expect(conHoy(days, ahora, now)).toEqual(days);
  });
});
