import { z } from 'zod';
import { fetchJson } from '../http.js';
import { readEnv } from '../runtimeEnv.js';
import { swr } from '../cache.js';
import { metaFromCache, metaLocked, type ProviderResult } from '../respond.js';

// =============================================================================
// Fuentes OFICIALES de algunos indicadores macro: la oficina de estadísticas
// laborales de EE. UU. (BLS: IPC, empleo, salarios, precios de producción) y la
// de análisis económico (BEA: PIB, inflación PCE).
//
// Son las que publican el dato: van primero, a la hora exacta de la
// publicación. FRED republica las mismas cifras y queda de respaldo (ver
// fred.ts): si falta la clave de una de estas dos, si no responde o si lo que
// devuelve no tiene sentido, el indicador sale de FRED igual.
//
// Claves en el servidor (Vercel): BLS_API_KEY y BEA_API_KEY. Nunca en el código.
// =============================================================================

/** Observación numérica, en orden ASCENDENTE de fecha (YYYY-MM-DD). */
export interface ObsOficial {
  date: string;
  value: number;
}

export type FuenteOficial =
  | { tipo: 'bls'; serie: string }
  | { tipo: 'bea'; tabla: string; frecuencia: 'M' | 'Q'; linea: RegExp };

export function blsConfigurado(): boolean {
  return Boolean(readEnv('BLS_API_KEY'));
}

export function beaConfigurado(): boolean {
  return Boolean(readEnv('BEA_API_KEY'));
}

export function oficialConfigurada(f: FuenteOficial): boolean {
  return f.tipo === 'bls' ? blsConfigurado() : beaConfigurado();
}

/** Nombre corto de la fuente, para la etiqueta del dato. */
export function nombreFuente(f: FuenteOficial): 'BLS' | 'BEA' {
  return f.tipo === 'bls' ? 'BLS' : 'BEA';
}

// --- BLS ----------------------------------------------------------------------

const BLS = 'https://api.bls.gov/publicAPI/v2/timeseries/data/';
/** Con clave, la API v2 da hasta 20 años por consulta. */
const BLS_MAX_ANOS = 20;

const BlsSchema = z.object({
  status: z.string(),
  message: z.array(z.string()).optional(),
  Results: z
    .object({
      series: z.array(
        z.object({
          seriesID: z.string(),
          data: z.array(z.object({ year: z.string(), period: z.string(), value: z.string() })),
        }),
      ),
    })
    .optional(),
});

/** Los meses de una serie del BLS (M01-M12; M13 es la media anual), en orden. */
function mesesBls(datos: { year: string; period: string; value: string }[]): ObsOficial[] {
  return datos
    .filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period))
    .map((d) => ({ date: `${d.year}-${d.period.slice(1)}-01`, value: Number(d.value.replace(/,/g, '')) }))
    .filter((d) => Number.isFinite(d.value))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function estadoBls(raw: unknown, que: string) {
  const r = BlsSchema.parse(raw);
  if (r.status !== 'REQUEST_SUCCEEDED') {
    throw new Error(`BLS ${que}: ${r.status}${r.message?.length ? ` (${r.message.join(' ')})` : ''}`);
  }
  return r;
}

/** Lee la respuesta del BLS para una serie: solo los meses. */
export function leerBls(raw: unknown, serie: string): ObsOficial[] {
  const r = estadoBls(raw, serie);
  const puntos = mesesBls(r.Results?.series.find((s) => s.seriesID === serie)?.data ?? []);
  if (puntos.length === 0) throw new Error(`BLS ${serie}: sin datos${r.message?.length ? ` (${r.message.join(' ')})` : ''}`);
  return puntos;
}

/**
 * Lee la respuesta del BLS para varias series a la vez. Una serie sin datos no
 * tumba a las demás: se queda fuera y quien la pida pasa a FRED.
 */
export function leerLoteBls(raw: unknown, series: readonly string[]): Record<string, ObsOficial[]> {
  const r = estadoBls(raw, series.join(','));
  const out: Record<string, ObsOficial[]> = {};
  for (const id of series) {
    const puntos = mesesBls(r.Results?.series.find((s) => s.seriesID === id)?.data ?? []);
    if (puntos.length > 0) out[id] = puntos;
  }
  return out;
}

/**
 * Varias series del BLS en UNA consulta (admite hasta 50). Con clave, el BLS da
 * 500 consultas al día; pedirlas de una en una multiplicaba el gasto por cada
 * arranque en frío de cada copia del servidor.
 */
export async function lotesBls(series: readonly string[], anos: number): Promise<Record<string, ObsOficial[]>> {
  const hasta = new Date().getUTCFullYear();
  const body = JSON.stringify({
    seriesid: series,
    startyear: String(hasta - Math.min(anos, BLS_MAX_ANOS) + 1),
    endyear: String(hasta),
    registrationkey: readEnv('BLS_API_KEY'),
  });
  const raw = await fetchJson<unknown>(BLS, {
    provider: 'bls',
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json' },
    timeoutMs: 12_000,
  });
  return leerLoteBls(raw, series);
}

export async function seriesBls(serie: string, anos: number): Promise<ObsOficial[]> {
  const lote = await lotesBls([serie], anos);
  const puntos = lote[serie];
  if (!puntos) throw new Error(`BLS ${serie}: sin datos`);
  return puntos;
}

// --- BEA ----------------------------------------------------------------------

const BEA = 'https://apps.bea.gov/api/data';

const FilaBea = z.object({
  LineNumber: z.string(),
  LineDescription: z.string(),
  TimePeriod: z.string(),
  DataValue: z.string(),
});

/** «2026M09» → «2026-09-01»; «2026Q3» → «2026-07-01» (como fecha FRED: el primer mes del trimestre). */
export function fechaBea(periodo: string): string | null {
  const m = /^(\d{4})M(\d{2})$/.exec(periodo);
  if (m) return `${m[1]}-${m[2]}-01`;
  const q = /^(\d{4})Q([1-4])$/.exec(periodo);
  if (q) return `${q[1]}-${String((Number(q[2]) - 1) * 3 + 1).padStart(2, '0')}-01`;
  return null;
}

/**
 * Lee la respuesta del BEA y se queda con la fila cuya descripción coincide
 * (por nombre, no por número de línea: el número cambia entre revisiones de
 * las tablas). Si varias coinciden, la de número de línea más bajo.
 */
export function leerBea(raw: unknown, linea: RegExp, etiqueta: string): ObsOficial[] {
  const api = (raw as { BEAAPI?: { Results?: unknown; Error?: unknown } } | null)?.BEAAPI;
  const resultados = api?.Results as { Data?: unknown; Error?: unknown } | undefined;
  const error = api?.Error ?? resultados?.Error;
  if (error) {
    const detalle = (error as { APIErrorDescription?: string }).APIErrorDescription ?? JSON.stringify(error).slice(0, 200);
    throw new Error(`BEA ${etiqueta}: ${detalle}`);
  }
  const filas = z.array(FilaBea).parse(resultados?.Data ?? []);
  const coinciden = filas.filter((f) => linea.test(f.LineDescription.trim()));
  if (coinciden.length === 0) throw new Error(`BEA ${etiqueta}: no aparece la fila buscada`);
  const numero = Math.min(...coinciden.map((f) => Number(f.LineNumber)));
  const puntos = coinciden
    .filter((f) => Number(f.LineNumber) === numero)
    .map((f) => ({ date: fechaBea(f.TimePeriod), value: Number(f.DataValue.replace(/,/g, '')) }))
    .filter((p): p is ObsOficial => p.date != null && Number.isFinite(p.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (puntos.length === 0) throw new Error(`BEA ${etiqueta}: sin datos`);
  return puntos;
}

export async function seriesBea(
  tabla: string,
  frecuencia: 'M' | 'Q',
  linea: RegExp,
  anos: number,
): Promise<ObsOficial[]> {
  const hasta = new Date().getUTCFullYear();
  const lista = Array.from({ length: anos }, (_, i) => hasta - anos + 1 + i).join(',');
  const url =
    `${BEA}?UserID=${encodeURIComponent(readEnv('BEA_API_KEY') ?? '')}&method=GetData&datasetname=NIPA` +
    `&TableName=${tabla}&Frequency=${frecuencia}&Year=${lista}&ResultFormat=JSON`;
  const raw = await fetchJson<unknown>(url, { provider: `bea:${tabla}`, timeoutMs: 12_000 });
  return leerBea(raw, linea, tabla);
}

/** Las observaciones de una fuente oficial, para los últimos `anos` años. */
export function seriesOficial(f: FuenteOficial, anos: number): Promise<ObsOficial[]> {
  return f.tipo === 'bls' ? seriesBls(f.serie, anos) : seriesBea(f.tabla, f.frecuencia, f.linea, anos);
}

/**
 * Para «Estado de fuentes»: ¿responde la fuente oficial? Pide una serie corta,
 * sin respaldo: así se ve si la clave de Vercel funciona. Guardada 15 minutos:
 * el panel se refresca cada minuto mientras está abierto y cada vista gastaba
 * una consulta de la cuota diaria.
 */
export async function probarOficial(tipo: 'bls' | 'bea'): Promise<ProviderResult<null>> {
  if (tipo === 'bls' && !blsConfigurado()) {
    return { data: null, meta: metaLocked('bls', 'Configura BLS_API_KEY en el servidor: mientras, esos datos salen de FRED.') };
  }
  if (tipo === 'bea' && !beaConfigurado()) {
    return { data: null, meta: metaLocked('bea', 'Configura BEA_API_KEY en el servidor: mientras, esos datos salen de FRED.') };
  }
  const r = await swr(`prueba:${tipo}`, { ttlMs: 15 * 60_000, staleMs: 0 }, async () => {
    const puntos =
      tipo === 'bls'
        ? await seriesBls('CUSR0000SA0L1E', 1)
        : await seriesBea('T10101', 'Q', /^Gross domestic product$/i, 2);
    return puntos[puntos.length - 1]!.date;
  });
  return { data: null, meta: metaFromCache(tipo, r.status === 'stale' ? 'stale' : r.status, r.storedAt, { observedAt: r.value }) };
}
