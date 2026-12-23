import { describe, it, expect } from 'vitest';
import { computeOpportunityScore, type ScoreSources } from './opportunityScore';

/** Fuente vacía: ningún bloque tiene datos. */
const vacio: ScoreSources = {
  drawdownFromAthPct: null,
  price: null,
  mvrv: null,
  nupl: null,
  puell: null,
  cycleLow: null,
  cycleHigh: null,
  daysSinceHalving: null,
  rsi14: null,
  sma50: null,
  sma200: null,
  sma200w: null,
  cross: 'ninguno',
  return30d: null,
  return90d: null,
  fearGreed: null,
  fearGreedLabel: null,
  fundingRate: null,
  openInterestChange24hPct: null,
  longShortRatio: null,
  stablecoinChange30dPct: null,
  stablecoinTrend: null,
  hashrateEhs: null,
  nextDifficultyAdjustmentPct: null,
  mempoolBlocksToClear: null,
  volatility30d: null,
};

const con = (over: Partial<ScoreSources>): ScoreSources => ({ ...vacio, ...over });

describe('Score de oportunidad · rango y límites', () => {
  it('siempre queda entre 0 y 100', () => {
    const extremos: ScoreSources[] = [
      con({ drawdownFromAthPct: -99, mvrv: 0.1, nupl: -0.9, fearGreed: 0, rsi14: 1, volatility30d: 1 }),
      con({ drawdownFromAthPct: 0, mvrv: 12, nupl: 0.95, fearGreed: 100, rsi14: 99, volatility30d: 400 }),
    ];
    for (const fuente of extremos) {
      const r = computeOpportunityScore(fuente);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
      expect(Number.isFinite(r.score)).toBe(true);
    }
  });

  it('sin ningún dato devuelve 50 neutral y confianza baja', () => {
    const r = computeOpportunityScore(vacio);
    expect(r.score).toBe(50);
    expect(r.confianza).toBe('baja');
    expect(r.bloquesDisponibles).toBe(0);
    expect(r.faltantes).toHaveLength(7);
  });

  it('un contexto de miedo profundo puntúa más alto que uno de euforia', () => {
    const miedo = computeOpportunityScore(
      con({ drawdownFromAthPct: -68, fearGreed: 9, rsi14: 24, mvrv: 0.85, volatility30d: 40 }),
    );
    const euforia = computeOpportunityScore(
      con({ drawdownFromAthPct: -1, fearGreed: 92, rsi14: 82, mvrv: 3.6, volatility30d: 40 }),
    );
    expect(miedo.score).toBeGreaterThan(euforia.score);
    expect(miedo.score).toBeGreaterThan(60);
    expect(euforia.score).toBeLessThan(40);
  });
});

describe('Score de oportunidad · redistribución de pesos', () => {
  it('reparte el peso de los bloques sin datos entre los que sí lo tienen', () => {
    // Solo sentimiento (15) y liquidez (15) tienen datos: 30 de peso nominal.
    const r = computeOpportunityScore(con({ fearGreed: 50, stablecoinChange30dPct: 1 }));

    const sentimiento = r.bloques.find((b) => b.id === 'sentimiento')!;
    const liquidez = r.bloques.find((b) => b.id === 'liquidez')!;
    const ciclo = r.bloques.find((b) => b.id === 'ciclo')!;

    // Los pesos efectivos de los disponibles deben sumar 100.
    const suma = r.bloques.reduce((acc, b) => acc + b.effectiveWeight, 0);
    expect(suma).toBeCloseTo(100, 0);

    // Y mantener la proporción original entre ellos (15:15).
    expect(sentimiento.effectiveWeight / liquidez.effectiveWeight).toBeCloseTo(15 / 15, 1);

    // El bloque sin datos no aporta peso ni puntúa cero.
    expect(ciclo.score).toBeNull();
    expect(ciclo.effectiveWeight).toBe(0);
  });

  it('un dato ausente NO se trata como cero (no hunde el score)', () => {
    // Contexto claramente favorable pero con la mitad de las fuentes caídas.
    const completo = computeOpportunityScore(
      con({ drawdownFromAthPct: -60, fearGreed: 12, rsi14: 28, volatility30d: 35, stablecoinChange30dPct: 4 }),
    );
    const parcial = computeOpportunityScore(con({ drawdownFromAthPct: -60, fearGreed: 12 }));

    // Al perder fuentes el score se mueve poco; lo que baja es la confianza.
    expect(Math.abs(completo.score - parcial.score)).toBeLessThan(20);
    expect(parcial.score).toBeGreaterThan(55);
  });

  it('declara la confianza según la cobertura de peso disponible', () => {
    const todo = computeOpportunityScore(
      con({
        drawdownFromAthPct: -40,
        mvrv: 1.5,
        rsi14: 50,
        price: 60000,
        sma200: 60000,
        fearGreed: 50,
        fundingRate: 0.0001,
        stablecoinChange30dPct: 0,
        nextDifficultyAdjustmentPct: 1,
        return365d: 20,
      }),
    );
    expect(todo.confianza).toBe('alta');
    expect(todo.bloquesDisponibles).toBe(7);
    expect(todo.faltantes).toHaveLength(0);

    const poco = computeOpportunityScore(con({ fearGreed: 50 }));
    expect(poco.confianza).toBe('baja');
    expect(poco.cobertura).toBe(15);
  });
});

describe('Score de oportunidad · explicabilidad', () => {
  it('ningún bloque puede dominar el resultado por sí solo', () => {
    // El sentimiento en su extremo solo puede mover su peso (15/100).
    const base = computeOpportunityScore(
      con({ drawdownFromAthPct: -30, rsi14: 50, fearGreed: 50, volatility30d: 45, stablecoinChange30dPct: 0 }),
    );
    const extremo = computeOpportunityScore(
      con({ drawdownFromAthPct: -30, rsi14: 50, fearGreed: 0, volatility30d: 45, stablecoinChange30dPct: 0 }),
    );
    const movimiento = extremo.score - base.score;
    // Con esos bloques activos el sentimiento pesa ~24%: mover el índice de 50
    // a 0 no puede desplazar el total más de ~15 puntos.
    expect(movimiento).toBeGreaterThan(0);
    expect(movimiento).toBeLessThan(20);
  });

  it('cada bloque publica los datos que ha usado y una explicación', () => {
    const r = computeOpportunityScore(con({ fearGreed: 8, fearGreedLabel: 'Miedo extremo' }));
    const sentimiento = r.bloques.find((b) => b.id === 'sentimiento')!;
    expect(sentimiento.inputs).toContainEqual({
      label: 'Miedo y codicia',
      value: '8',
      nota: 'Miedo extremo',
    });
    expect(sentimiento.explanation.length).toBeGreaterThan(20);
    expect(sentimiento.score).toBeGreaterThan(85);
  });

  it('enumera los motivos que suben y bajan el score', () => {
    const r = computeOpportunityScore(
      con({
        drawdownFromAthPct: -65, // sube
        mvrv: 0.9,
        fearGreed: 10, // sube
        fundingRate: 0.0012, // baja (largos pagando mucho)
        openInterestChange24hPct: 25, // baja
        volatility30d: 95, // baja
      }),
    );
    expect(r.suben.length).toBeGreaterThan(0);
    expect(r.bajan.length).toBeGreaterThan(0);
    expect(r.suben.join(' ')).toMatch(/Ciclo|Sentimiento/);
  });

  it('tolera valores no finitos sin romper el resultado', () => {
    const r = computeOpportunityScore(
      con({
        drawdownFromAthPct: Number.NaN,
        mvrv: Number.POSITIVE_INFINITY,
        fearGreed: 45,
      }),
    );
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});

describe('Score de oportunidad · liquidez macro', () => {
  it('la Fed y la M2 entran en el bloque de liquidez', () => {
    const r = computeOpportunityScore(con({ fedLiquidityChangePct: 3, fedLiquidityWeeks: 8, m2YoyPct: 4.5 }));
    const liquidez = r.bloques.find((b) => b.id === 'liquidez')!;
    expect(liquidez.score).not.toBeNull();
    expect(liquidez.inputs.map((i) => i.label)).toEqual(['Liquidez neta Fed (8 sem.)', 'M2 interanual']);
  });

  it('liquidez de la Fed creciendo puntúa más que contrayéndose', () => {
    const sube = computeOpportunityScore(con({ fedLiquidityChangePct: 5, stablecoinChange30dPct: 1 }));
    const baja = computeOpportunityScore(con({ fedLiquidityChangePct: -5, stablecoinChange30dPct: 1 }));
    const nota = (r: typeof sube) => r.bloques.find((b) => b.id === 'liquidez')!.score!;
    expect(nota(sube)).toBeGreaterThan(nota(baja));
  });

  it('sin datos macro el bloque sigue funcionando solo con stablecoins', () => {
    const r = computeOpportunityScore(con({ stablecoinChange30dPct: 1.5 }));
    expect(r.bloques.find((b) => b.id === 'liquidez')!.score).toBe(Math.round(((1.5 + 5) / 13) * 100));
  });

  it('los pesos nominales siguen sumando 100', () => {
    const r = computeOpportunityScore(vacio);
    expect(r.bloques.reduce((acc, b) => acc + b.weight, 0)).toBe(100);
  });
});

describe('Score de oportunidad · calibración (auditoría con la serie real 2010-2026)', () => {
  const nota = (r: ReturnType<typeof computeOpportunityScore>, id: string) => r.bloques.find((b) => b.id === id)!.score;

  it('el NUPL es 1 − 1/MVRV: se enseña pero no vota (antes el MVRV contaba doble)', () => {
    const a = computeOpportunityScore(con({ mvrv: 2, nupl: 0.5 }));
    const b = computeOpportunityScore(con({ mvrv: 2, nupl: -0.4 }));
    expect(nota(a, 'ciclo')).toBe(nota(b, 'ciclo'));
    expect(a.bloques.find((x) => x.id === 'ciclo')!.inputs.map((i) => i.label)).toContain('NUPL');
  });

  it('el Puell y la congestión se enseñan pero no votan', () => {
    const puellAlto = computeOpportunityScore(con({ drawdownFromAthPct: -20, puell: 3.5 }));
    const puellBajo = computeOpportunityScore(con({ drawdownFromAthPct: -20, puell: 0.5 }));
    expect(nota(puellAlto, 'ciclo')).toBe(nota(puellBajo, 'ciclo'));
    const r = computeOpportunityScore(con({ mempoolBlocksToClear: 3 }));
    expect(nota(r, 'red')).toBeNull();
  });

  it('la volatilidad no vota: el recorrido del último año sí', () => {
    expect(nota(computeOpportunityScore(con({ volatility30d: 27 })), 'riesgo')).toBeNull();
    const subida = computeOpportunityScore(con({ return365d: 180 }));
    const caida = computeOpportunityScore(con({ return365d: -50 }));
    expect(nota(subida, 'riesgo')!).toBeLessThan(20);
    expect(nota(caida, 'riesgo')!).toBeGreaterThan(90);
  });

  it('el funding normal (0,01 % cada 8 h) y un interés abierto sin cambios son neutros', () => {
    expect(nota(computeOpportunityScore(con({ fundingRate: 0.0001 })), 'derivados')).toBe(50);
    expect(nota(computeOpportunityScore(con({ openInterestChange24hPct: 0 })), 'derivados')).toBe(50);
  });

  // Cuantiles de cuatro años como los de octubre de 2025: el MVRV iba de 1,2 a
  // 2,85 y la distancia a la media de 200 semanas, de −10 % a +190 %.
  const rampa = (de: number, a: number) => Array.from({ length: 21 }, (_, k) => de + ((a - de) * k) / 20);
  const techo2025 = con({
    mvrv: 2.29,
    price: 124_800,
    sma200: 105_700, // +18 %
    sma200w: 53_700, // +132 %
    return365d: 99,
    cuantiles: { mvrv: rampa(1.2, 2.85), mayer: rampa(-25, 60), dist200w: rampa(-10, 190), ret365: rampa(-40, 160) },
  });

  it('con su historia de cuatro años, el techo de 2025 sale como riesgo (no como «exigente»)', () => {
    const conHistoria = computeOpportunityScore(techo2025);
    const sinHistoria = computeOpportunityScore({ ...techo2025, cuantiles: undefined });
    expect(nota(conHistoria, 'ciclo')!).toBeLessThan(nota(sinHistoria, 'ciclo')!);
    expect(nota(conHistoria, 'tecnico')!).toBeLessThan(nota(sinHistoria, 'tecnico')!);
    expect(conHistoria.score).toBeLessThan(sinHistoria.score);
    expect(conHistoria.bloques.find((b) => b.id === 'ciclo')!.inputs.find((i) => i.label === 'MVRV')!.nota).toMatch(/^percentil \d+ en 4 años$/);
  });

  it('sin cuantiles (respuesta antigua o fuente de respaldo) usa los umbrales fijos', () => {
    const r = computeOpportunityScore(con({ mvrv: 0.8 }));
    expect(nota(r, 'ciclo')).toBe(100);
  });

  it('la capitulación de los mineros (dificultad a la baja) resta riesgo, no lo suma', () => {
    expect(nota(computeOpportunityScore(con({ nextDifficultyAdjustmentPct: -6.36 })), 'red')).toBeGreaterThan(65);
    expect(nota(computeOpportunityScore(con({ nextDifficultyAdjustmentPct: 0 })), 'red')).toBe(50);
    const subida = nota(computeOpportunityScore(con({ nextDifficultyAdjustmentPct: 8 })), 'red')!;
    expect(subida).toBeLessThan(50);
    expect(subida).toBeGreaterThanOrEqual(35);
  });

  it('un precio en vivo bajo el suelo del ciclo es el nuevo suelo (0 %), no −1 %', () => {
    const r = computeOpportunityScore(con({ price: 41_000, cycleLow: 41_705, cycleHigh: 115_254 }));
    const pos = r.bloques.find((b) => b.id === 'ciclo')!.inputs.find((i) => i.label === 'Posición en el rango del ciclo');
    expect(pos!.value).toBe('0%');
  });

  it('los motivos solo nombran bloques que se inclinan con claridad', () => {
    // Liquidez algo por debajo de 50 (zona neutra) y con mucho peso: resta más
    // de un punto, pero su explicación es neutra y no sale como motivo.
    const r = computeOpportunityScore(con({ stablecoinChange30dPct: 0.6, fearGreed: 50 }));
    const liquidez = nota(r, 'liquidez')!;
    expect(liquidez).toBeGreaterThanOrEqual(40);
    expect(liquidez).toBeLessThan(48);
    expect(r.bajan).toEqual([]);
    expect(r.suben).toEqual([]);
  });
});
