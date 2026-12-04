import { describe, it, expect, vi, beforeEach } from 'vitest';

// La capa HTTP y la caché se falsean: lo que se prueba es qué se publica y
// cómo, no la red.
const fetchJson = vi.fn();
vi.mock('../http.js', () => ({ fetchJson: (...args: unknown[]) => fetchJson(...args) }));
// Como la de verdad, las cargas simultáneas de una misma clave esperan a UNA.
const enVuelo = new Map<string, Promise<unknown>>();
vi.mock('../cache.js', () => ({
  swr: async (key: string, _ttl: unknown, load: () => Promise<unknown>) => {
    let carga = enVuelo.get(key);
    if (!carga) {
      carga = load().finally(() => enVuelo.delete(key));
      enVuelo.set(key, carga);
    }
    return { value: await carga, status: 'live', storedAt: Date.parse('2026-10-03T08:00:00Z') };
  },
}));
const env: Record<string, string | undefined> = { FRED_API_KEY: 'clave' };
vi.mock('../runtimeEnv.js', () => ({ readEnv: (k: string) => env[k] }));

const { DEFS, getMacro, getMacroHistory, monthlyChange, netLiquidity, scaleToBillions, semanal, summarize, yoy } = await import('./fred.js');

/** Serie mensual ascendente desde `start` (YYYY-MM), con un valor por mes. */
function monthly(start: string, values: number[]) {
  const [y, m] = start.split('-').map(Number) as [number, number];
  return values.map((value, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return { date: d.toISOString().slice(0, 10), value };
  });
}

/** Serie diaria ascendente que termina el `end`, con `n` días. */
function daily(end: string, n: number, f: (i: number) => number) {
  const endMs = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(endMs - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
    value: f(i),
  }));
}

const def = (id: string) => DEFS.find((d) => d.id === id)!;

describe('variación interanual', () => {
  it('compara con el MISMO mes del año anterior', () => {
    const s = monthly('2024-01', [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 110, 112]);
    const out = yoy(s);
    // ene 25 frente a ene 24: 110 / 100.
    expect(out[0]).toEqual({ date: '2025-01-01', value: 10 });
    expect(out[1]!.value).toBeCloseTo(10.89, 2);
  });

  it('si falta un mes no compara con el que no toca', () => {
    // Falta marzo de 2024: contar doce posiciones hacia atrás cruzaría meses.
    const s = monthly('2024-01', [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 120, 121, 122]).filter(
      (p) => p.date !== '2024-03-01',
    );
    const marzo25 = yoy(s).find((p) => p.date === '2025-03-01');
    expect(marzo25).toBeUndefined();
  });
});

describe('unidades de FRED', () => {
  it('lleva millones, miles de millones y billones a miles de millones', () => {
    expect(scaleToBillions('Millions of U.S. Dollars')).toBe(0.001);
    expect(scaleToBillions('Billions of U.S. Dollars')).toBe(1);
    expect(scaleToBillions('Trillions of U.S. Dollars')).toBe(1000);
  });

  it('una unidad desconocida se rechaza en vez de suponerla', () => {
    expect(() => scaleToBillions('Index 2015=100')).toThrow(/no reconocida/);
  });
});

describe('liquidez neta de la Fed', () => {
  const walcl = [
    { date: '2026-09-16', value: 6600 },
    { date: '2026-09-23', value: 6580 },
  ];
  const tga = [
    { date: '2026-09-16', value: 800 },
    { date: '2026-09-23', value: 850 },
  ];
  const rrp = [
    { date: '2026-09-15', value: 40 },
    { date: '2026-09-22', value: 30 },
    { date: '2026-09-23', value: 25 },
  ];

  it('resta TGA y RRP de la misma fecha o la anterior más cercana', () => {
    expect(netLiquidity(walcl, tga, rrp)).toEqual([
      { date: '2026-09-16', value: 5760 },
      { date: '2026-09-23', value: 5705 },
    ]);
  });

  it('no publica una cifra fuera de rango: delataría un error de unidades', () => {
    // Balance leído en millones sin escalar: 6.600.000 «miles de millones».
    const mal = walcl.map((p) => ({ ...p, value: p.value * 1000 }));
    expect(() => netLiquidity(mal, tga, rrp)).toThrow(/fuera de rango/);
  });
});

describe('resumen de un indicador', () => {
  it('mensual: compara con el dato publicado justo antes', () => {
    const s = summarize(def('desempleo'), monthly('2025-09', [4.1, 4.2, 4.2, 4.3, 4.4]), 'x');
    expect(s.value).toBe(4.4);
    expect(s.previous).toBe(4.3);
    expect(s.previousAt).toBe('2025-12-01');
    expect(s.change).toBe(0.1);
    expect(s.changeLabel).toBe('vs mes anterior');
    expect(s.trend).toBe('sube');
  });

  it('diaria: compara con hace un mes, no con ayer', () => {
    const s = summarize(def('vix'), daily('2026-10-02', 100, (i) => 30 - i * 0.12), 'x');
    expect(s.observedAt).toBe('2026-10-02');
    expect(s.changeLabel).toBe('vs hace 1 mes');
    // 30 días atrás son 30 posiciones: 0,12 × 30 = 3,6 puntos menos.
    expect(s.change).toBeCloseTo(-3.6, 1);
    expect(s.trend).toBe('baja');
    // La minigráfica se adelgaza, pero conserva el último punto.
    expect(s.spark.length).toBeLessThanOrEqual(31);
    expect(s.spark[s.spark.length - 1]).toBe(s.value);
  });

  it('dentro del umbral la tendencia es «estable»', () => {
    const s = summarize(def('desempleo'), monthly('2025-06', [4.1, 4.1, 4.15, 4.1, 4.12]), 'x');
    expect(s.trend).toBe('estable');
  });

  it('sin observaciones no inventa un valor', () => {
    expect(() => summarize(def('vix'), [], 'x')).toThrow(/sin valor/);
  });
});

describe('getMacro', () => {
  beforeEach(() => {
    fetchJson.mockReset();
    env.FRED_API_KEY = 'clave';
  });

  /** Respuesta de FRED para una URL: unidades u observaciones (descendentes). */
  function fred(url: string) {
    const id = new URL(url).searchParams.get('series_id')!;
    if (url.includes('/fred/series?')) {
      const units = id === 'RRPONTSYD' ? 'Billions of U.S. Dollars' : 'Millions of U.S. Dollars';
      return { seriess: [{ units }] };
    }
    const n = id === 'RRPONTSYD' ? 160 : 40;
    const weekly = ['WALCL', 'WTREGEN', 'NFCI'].includes(id);
    const monthlySeries = [
      'M2SL', 'CPIAUCSL', 'UNRATE', 'CFNAIMA3', 'GACDFSA066MSFRBPHI',
      'CPILFESL', 'PCEPILFE', 'PPIFIS', 'PAYEMS', 'CES0500000003',
    ].includes(id);
    const quarterly = id === 'A191RL1Q225SBEA';
    const stepDays = quarterly ? 91 : monthlySeries ? 30 : weekly ? 7 : 1;
    const base: Record<string, number> = {
      WALCL: 6_600_000, WTREGEN: 800_000, RRPONTSYD: 30, M2SL: 21_000, CPIAUCSL: 320,
      PAYEMS: 159_000, CES0500000003: 36,
    };
    const end = Date.parse('2026-10-01T00:00:00Z');
    const observations = Array.from({ length: n }, (_, i) => ({
      date: new Date(end - i * stepDays * 86_400_000).toISOString().slice(0, 10),
      value: String((base[id] ?? 2) * (1 + 0.001 * (n - i))),
    }));
    return { observations };
  }

  it('publica todos los indicadores con su fecha real y sin huecos', async () => {
    fetchJson.mockImplementation(async (url: string) => fred(url));
    const { data, meta } = await getMacro();

    expect(data.missing).toEqual([]);
    expect(data.series.map((s) => s.id)).toEqual(DEFS.map((d) => d.id));
    for (const s of data.series) {
      expect(Number.isFinite(s.value)).toBe(true);
      expect(s.observedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.cadence.length).toBeGreaterThan(0);
    }
    // La liquidez neta se calcula en miles de millones: 6.600 − 800 − 30.
    const neta = data.series.find((s) => s.id === 'liquidez-fed')!;
    expect(neta.value).toBeGreaterThan(5000);
    expect(neta.value).toBeLessThan(7000);
    expect(meta.status).toBe('live');
  });

  it('una serie que falla se declara y las demás siguen', async () => {
    fetchJson.mockImplementation(async (url: string) => {
      if (url.includes('GACDFSA066MSFRBPHI')) throw new Error('Bad Request');
      return fred(url);
    });
    const { data, meta } = await getMacro();

    expect(data.series.some((s) => s.id === 'manufactura')).toBe(false);
    expect(data.missing).toEqual([
      expect.objectContaining({ id: 'manufactura', reason: expect.stringContaining('Bad Request') }),
    ]);
    expect(data.series.length).toBe(DEFS.length - 1);
    expect(meta.note).toMatch(/Manufactura/);
  });

  it('sin clave el bloque queda bloqueado, sin datos de relleno', async () => {
    env.FRED_API_KEY = undefined;
    const { data, meta } = await getMacro();
    expect(data.series).toEqual([]);
    expect(meta.status).toBe('locked');
    expect(fetchJson).not.toHaveBeenCalled();
  });
});

describe('nóminas: empleos creados en el mes', () => {
  it('resta el mes anterior, solo entre meses consecutivos', () => {
    const niveles = [
      { date: '2026-06-01', value: 159_000 },
      { date: '2026-07-01', value: 159_150 },
      // falta agosto
      { date: '2026-09-01', value: 159_400 },
      { date: '2026-10-01', value: 159_420 },
    ];
    expect(monthlyChange(niveles)).toEqual([
      { date: '2026-07-01', value: 150 },
      { date: '2026-10-01', value: 20 },
    ]);
  });
});

describe('histórico de un indicador diario', () => {
  it('se queda con un punto por semana, el último de cada una', () => {
    const dias = daily('2026-10-04', 14, (i) => i);
    const semanas = semanal(dias);
    expect(semanas.length).toBeLessThanOrEqual(3);
    expect(semanas[semanas.length - 1]).toEqual(dias[dias.length - 1]);
  });
});

describe('fuente oficial (BLS / BEA) con FRED de respaldo', () => {
  beforeEach(() => {
    fetchJson.mockReset();
    env.FRED_API_KEY = 'clave';
    env.BLS_API_KEY = 'bls';
    env.BEA_API_KEY = undefined;
  });

  /** Respuesta del BLS para una serie: meses de 2024 a 2026 con el valor que se pida. */
  function bls(serie: string, valor: (i: number) => number) {
    const data = [];
    for (let i = 0; i < 34; i++) {
      const d = new Date(Date.UTC(2024, i, 1));
      data.push({ year: String(d.getUTCFullYear()), period: `M${String(d.getUTCMonth() + 1).padStart(2, '0')}`, value: String(valor(i)) });
    }
    data.push({ year: '2025', period: 'M13', value: '999' }); // media anual: se ignora
    return { status: 'REQUEST_SUCCEEDED', Results: { series: [{ seriesID: serie, data: data.reverse() }] } };
  }

  /** Respuesta del BLS para varias series a la vez, como la da su API. */
  function lote(series: string[], valor: (i: number) => number) {
    return { status: 'REQUEST_SUCCEEDED', Results: { series: series.flatMap((id) => bls(id, valor).Results.series) } };
  }

  function respuesta(url: string, opts?: { body?: string }) {
    if (url.startsWith('https://api.bls.gov')) {
      const series = JSON.parse(opts!.body!).seriesid as string[];
      return lote(series, (i) => 300 * (1 + 0.003 * i));
    }
    const id = new URL(url).searchParams.get('series_id')!;
    if (url.includes('/fred/series?')) return { seriess: [{ units: 'Millions of U.S. Dollars' }] };
    const end = Date.parse('2026-10-01T00:00:00Z');
    return {
      observations: Array.from({ length: 40 }, (_, i) => ({
        date: new Date(end - i * 30 * 86_400_000).toISOString().slice(0, 10),
        value: String((id === 'PAYEMS' ? 159_000 : 2) * (1 + 0.001 * (40 - i))),
      })),
    };
  }

  it('con clave, el IPC subyacente sale del BLS y lo dice', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => respuesta(url, opts));
    const { data } = await getMacro();
    const ipc = data.series.find((s) => s.id === 'ipc-subyacente')!;
    expect(ipc.source).toBe('BLS');
    // ≈ +3,7 % interanual con un 0,3 % al mes.
    expect(ipc.value).toBeGreaterThan(3);
    expect(ipc.value).toBeLessThan(4.5);
    // La PCE (BEA, sin clave) sale de FRED.
    expect(data.series.find((s) => s.id === 'pce-subyacente')!.source).toBe('FRED');
  });

  it('si el BLS falla, el dato sale de FRED', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => {
      if (url.startsWith('https://api.bls.gov')) throw new Error('HTTP 503');
      return respuesta(url, opts);
    });
    const { data } = await getMacro();
    for (const id of ['ipc-subyacente', 'ppi', 'nominas', 'salarios']) {
      expect(data.missing.map((m) => m.id)).not.toContain(id);
      expect(data.series.find((s) => s.id === id)!.source).toBe('FRED');
    }
  });

  it('una cifra oficial absurda se descarta y se usa FRED', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => {
      if (url.startsWith('https://api.bls.gov')) {
        const series = JSON.parse(opts!.body!).seriesid as string[];
        // Niveles que se disparan: una interanual de miles por ciento.
        return lote(series, (i) => (i > 30 ? 30_000 : 300));
      }
      return respuesta(url, opts);
    });
    const { data } = await getMacro();
    expect(data.series.find((s) => s.id === 'ipc-subyacente')!.source).toBe('FRED');
  });

  it('las cuatro series del BLS salen de UNA consulta', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => respuesta(url, opts));
    const { data } = await getMacro();
    const consultas = fetchJson.mock.calls.filter(([url]) => String(url).startsWith('https://api.bls.gov'));
    expect(consultas).toHaveLength(1);
    expect(JSON.parse((consultas[0]![1] as { body: string }).body).seriesid).toHaveLength(4);
    for (const id of ['ipc-subyacente', 'ppi', 'nominas', 'salarios']) {
      expect(data.series.find((s) => s.id === id)!.source).toBe('BLS');
    }
  });

  it('si al lote le falta una serie, solo esa sale de FRED', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => {
      if (url.startsWith('https://api.bls.gov')) {
        const series = (JSON.parse(opts!.body!).seriesid as string[]).filter((id) => id !== 'WPSFD4');
        return lote(series, (i) => 300 * (1 + 0.003 * i));
      }
      return respuesta(url, opts);
    });
    const { data } = await getMacro();
    expect(data.series.find((s) => s.id === 'ppi')!.source).toBe('FRED');
    expect(data.series.find((s) => s.id === 'salarios')!.source).toBe('BLS');
  });

  it('el histórico usa la misma cadena de fuentes', async () => {
    fetchJson.mockImplementation(async (url: string, opts?: { body?: string }) => respuesta(url, opts));
    const { data } = await getMacroHistory('salarios');
    expect(data.source).toBe('BLS');
    expect(data.points.length).toBeGreaterThan(5);
    expect(data.points.every((p, i, all) => i === 0 || p.at > all[i - 1]!.at)).toBe(true);
  });
});
