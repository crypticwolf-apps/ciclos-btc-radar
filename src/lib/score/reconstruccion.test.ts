import { describe, expect, it } from 'vitest';
import { reconstruirTemperatura } from './reconstruccion';
import { cambioComparable, conHoy, type DailySnapshot } from './snapshot';
import { diasTemperatura } from '../../hooks/useScoreHistory';

const DAY = 86_400_000;
const T0 = Date.parse('2018-01-01T00:00:00Z');
const N = 3400;

/** Una serie que sube sin parar hasta el día `pico` y luego cae un 60 %. */
function serie(pico: number) {
  return Array.from({ length: N }, (_, i) => ({
    t: T0 + i * DAY,
    price: i <= pico ? 1000 * Math.exp(i / 900) : 1000 * Math.exp(pico / 900) * (1 - 0.6 * Math.min(1, (i - pico) / 300)),
  }));
}
const fng = (v: (i: number) => number) => Array.from({ length: N }, (_, i) => ({ t: T0 + i * DAY, value: v(i) }));

describe('reconstruirTemperatura', () => {
  it('un día por fecha, el riesgo alto en el techo y bajo tras la caída', () => {
    const pico = N - 320;
    const r = reconstruirTemperatura(serie(pico), [], fng((i) => (i <= pico ? 85 : 15)), [], 400);
    expect(r.scores).toHaveLength(400);
    expect(r.desde).toBe(new Date(T0 + (N - 400) * DAY).toISOString().slice(0, 10));
    const enPico = r.scores[pico - (N - 400)]!;
    const alFinal = r.scores[r.scores.length - 1]!;
    // En la escala de oportunidad: poca en el techo, mucha tras caer un 60 %.
    expect(enPico).toBeLessThan(40);
    expect(alFinal).toBeGreaterThan(enPico + 25);
    // Sin liquidez, votan ciclo, técnico, sentimiento y recorrido: 67 % del peso.
    expect(r.cobertura.every((c) => c === 67)).toBe(true);
    expect(r.liquidez).toEqual([]);
  });

  it('la liquidez entra con lo publicado ese día: la M2 de un mes, casi dos meses después', () => {
    const fin = T0 + (N - 1) * DAY;
    const liquidez = (m2: { t: number; y: number }[]) => ({
      stablecoins: Array.from({ length: 200 }, (_, i) => ({ t: fin - (199 - i) * DAY, y: 1e11 * (1 + i / 1000) })),
      m2,
      fed: Array.from({ length: 30 }, (_, i) => ({ t: fin - (29 - i) * 7 * DAY, y: 5000 + i * 10 })),
    });
    const calc = (m2: { t: number; y: number }[]) =>
      reconstruirTemperatura(serie(N), [], fng(() => 50), [], 10, liquidez(m2));
    const conDosMeses = calc([{ t: fin - 120 * DAY, y: 2 }, { t: fin - 20 * DAY, y: 9 }]);
    expect(conDosMeses.liquidez).toEqual(['stablecoins', 'fed', 'm2']);
    // Con liquidez votan cinco bloques: 82 % del peso.
    expect(conDosMeses.cobertura.every((c) => c === 82)).toBe(true);
    // La M2 de hace 20 días aún no se había publicado: es como si no estuviera…
    expect(conDosMeses.scores).toEqual(calc([{ t: fin - 120 * DAY, y: 2 }]).scores);
    // …y la de hace 120 días sí cuenta.
    expect(conDosMeses.scores).not.toEqual(calc([{ t: fin - 120 * DAY, y: 9 }]).scores);
  });
});

describe('diasTemperatura y cambioComparable', () => {
  const res = {
    configured: false,
    days: [],
    fases: { desde: '2026-12-01', fases: 'kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk', precios: Array.from({ length: 36 }, () => 45_000), source: 'x' },
    temperatura: { desde: '2026-12-01', scores: Array.from({ length: 22 }, () => 80), cobertura: Array.from({ length: 22 }, () => 82), liquidez: ['m2' as const] },
  };

  it('pasa la respuesta compacta a días, con su fase y su precio', () => {
    const dias = diasTemperatura(res);
    expect(dias).toHaveLength(22);
    expect(dias[0]).toMatchObject({ day: '2026-12-01', score: 80, fase: 'capitulacion', precio: 45_000, reconstruido: true, confianza: 'media' });
  });

  it('compara hoy con los mismos bloques que tuvo el día reconstruido', () => {
    const bloques = [
      { id: 'ciclo' as const, score: 80, weight: 22 },
      { id: 'tecnico' as const, score: 80, weight: 18 },
      { id: 'sentimiento' as const, score: 80, weight: 15 },
      { id: 'riesgo' as const, score: 80, weight: 12 },
      { id: 'liquidez' as const, score: 80, weight: 15 },
      // Derivados muy calientes hoy: el pasado reconstruido no los tiene.
      { id: 'derivados' as const, score: 10, weight: 12 },
      { id: 'red' as const, score: 50, weight: 6 },
    ];
    const hoy = conHoy(diasTemperatura(res), { score: 70, confianza: 'alta', cobertura: 100, bloques }, new Date('2026-12-23T12:00:00Z'));
    // Sin derivados ni red, hoy vale lo mismo que hace 7 días: sin cambio.
    expect(cambioComparable(hoy, bloques, 7)).toBe(0);
    // Con un día guardado de verdad (los siete bloques), la resta simple.
    const guardado: DailySnapshot = { ...hoy[hoy.length - 8]!, reconstruido: false, score: 66 };
    const conGuardado = [...hoy.slice(0, -8), guardado, ...hoy.slice(-7)];
    expect(cambioComparable(conGuardado, bloques, 7)).toBe(4);
  });
});
