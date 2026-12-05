import { describe, expect, it } from 'vitest';
import { congestionDe } from './red';

describe('congestionDe', () => {
  it('una cola larga a 1 sat/vB no es congestión', () => {
    expect(congestionDe(33, 1)?.label).toBe('Cola barata, sin presión');
    expect(congestionDe(2, 1)?.label).toBe('Despejada');
  });
  it('manda la comisión rápida', () => {
    expect(congestionDe(1, 12)?.label).toBe('Con cola');
    expect(congestionDe(1, 80)?.label).toBe('Congestionada');
  });
  it('sin comisiones, el tamaño de la cola', () => {
    expect(congestionDe(2, null)?.label).toBe('Despejada');
    expect(congestionDe(10, null)?.label).toBe('Con cola');
    expect(congestionDe(40, null)?.label).toBe('Congestionada');
    expect(congestionDe(null, null)).toBeNull();
  });
});
