import { describe, expect, it } from 'vitest';
import { posicionEnZonas, zonaEn } from './zonas';

const MVRV = [
  { nombre: 'bajo', hasta: 1 },
  { nombre: 'medio', hasta: 2 },
  { nombre: 'alto', hasta: 3.5 },
  { nombre: 'techo', hasta: 5 },
];

describe('escala por zonas', () => {
  it('cada valor cae en su zona, y el corte es de la siguiente', () => {
    expect([0.97, 1, 1.99, 2, 3.5, 9].map((v) => zonaEn(v, MVRV))).toEqual([0, 1, 1, 2, 3, 3]);
  });

  it('las zonas miden lo mismo y dentro va en proporción', () => {
    expect(posicionEnZonas(1, 0.5, MVRV)).toBe(25);
    expect(posicionEnZonas(0.75, 0.5, MVRV)).toBe(12.5);
    expect(posicionEnZonas(2.75, 0.5, MVRV)).toBe(62.5);
  });

  it('fuera de la escala, en la punta', () => {
    expect(posicionEnZonas(0.1, 0.5, MVRV)).toBe(0);
    expect(posicionEnZonas(40, 0.5, MVRV)).toBe(100);
  });
});
