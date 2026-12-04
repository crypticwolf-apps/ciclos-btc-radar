import { useId, useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bitcoin, RefreshCw } from 'lucide-react';
import type { MacroIndicator } from '@/types';
import type { MacroHistory } from '@/types/macro';
import type { PriceHistory } from '@/types/market';
import { useEnvelopeQuery } from '@/hooks/useEnvelopeQuery';
import { useCurrency } from '@/contexts/CurrencyContext';
import { Ventana } from '@/components/ui/Ventana';
import { SegmentedControl } from '@/components/ui/Controls';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { macroValor } from '@/lib/data/buildMarketData';
import { fechaEs } from '@/lib/intl';
import { cx } from '@/lib/format';
import { ESTADO, FRECUENCIA, NOMBRE_FUENTE, REFERENCIAS, fechaCorta, fechaDato } from './macroComun';

// =============================================================================
// Al tocar una tarjeta del entorno macro: su histórico.
//
// El dato de ahora y su lectura, el gráfico de los últimos años (1, 5 o todo
// lo que haya: 15 años en los mensuales, 5 en los diarios), con las líneas que
// ayudan a leerlo (el objetivo del 2 % de la Fed, el cero…), el máximo, el
// mínimo y la media del periodo, qué es y de dónde sale. Se pide al abrir y se
// guarda: volver a abrirla no repite la petición.
//
// «Comparar con BTC» dibuja encima el precio de Bitcoin (eje de la derecha, en
// escala logarítmica), para ver de un vistazo cómo se ha movido con la
// liquidez, la inflación o los tipos. Usa el mismo histórico que el gráfico del
// precio: si ya se abrió, no hace otra petición.
// =============================================================================

type Rango = '1a' | '5a' | 'todo';
const ANO = 365.25 * 86_400_000;
const AZUL_BTC = '#38bdf8';

/** El precio de cada fecha: el del último día con dato hasta entonces. */
function precioEn(serie: readonly { t: number; price: number }[], ms: number): number | null {
  let lo = 0;
  let hi = serie.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (serie[mid]!.t <= ms) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  // Fuera de la serie (antes de que empiece, o con un hueco de más de un mes), nada.
  if (found < 0 || ms - serie[found]!.t > 35 * 86_400_000) return null;
  return serie[found]!.price;
}

export default function MacroHistorial({ ind, onCerrar }: { ind: MacroIndicator; onCerrar: () => void }) {
  const q = useEnvelopeQuery<MacroHistory>(['macro', 'historico', ind.id], `/api/macro?serie=${encodeURIComponent(ind.id)}`, {
    staleTimeMs: 60 * 60_000,
  });
  const h = q.data?.data ?? null;
  const [rango, setRango] = useState<Rango>('5a');
  const degradado = `macrohist${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  // Bitcoin encima, solo si se pide.
  const [conBtc, setConBtc] = useState(false);
  const { currency, formatDirect } = useCurrency();
  const btcQ = useEnvelopeQuery<PriceHistory>(
    ['market', 'history', 'max', currency],
    `/api/market?series=history&days=max&vs=${currency}&historyVersion=2`,
    { staleTimeMs: 6 * 60 * 60_000, enabled: conBtc },
  );
  const btc = conBtc ? (btcQ.data?.data?.points ?? null) : null;

  const ultimoMs = h && h.points.length > 0 ? Date.parse(h.points[h.points.length - 1]!.at) : 0;
  const anosTotales = h && h.points.length > 1 ? (ultimoMs - Date.parse(h.points[0]!.at)) / ANO : 0;

  const puntos = useMemo(() => {
    if (!h) return [];
    const desde = rango === 'todo' ? -Infinity : ultimoMs - (rango === '1a' ? 1 : 5) * ANO;
    const vista = h.points.filter((p) => Date.parse(p.at) >= desde);
    if (!btc || btc.length === 0) return vista;
    return vista.map((p) => ({ ...p, btc: precioEn(btc, Date.parse(p.at)) }));
  }, [h, rango, ultimoMs, btc]);
  const hayBtc = btc != null && puntos.some((p) => 'btc' in p && p.btc != null);

  const resumen = useMemo(() => {
    if (puntos.length === 0) return null;
    let max = puntos[0]!;
    let min = puntos[0]!;
    let suma = 0;
    for (const p of puntos) {
      if (p.value > max.value) max = p;
      if (p.value < min.value) min = p;
      suma += p.value;
    }
    return { max, min, media: suma / puntos.length };
  }, [puntos]);

  const formato = h?.format ?? ind.formato;
  const frecuencia = h?.frequency ?? ind.frecuencia;
  const conUnidad = (v: number) => `${macroValor(formato, v)}${formato === 'usd-bn' ? ' mil M$' : ''}`;
  // En el eje, sin decimales de sobra.
  const eje = (v: number) => (formato === 'usd-bn' ? macroValor(formato, v) : macroValor(formato, Math.round(v * 10) / 10));
  const anosVista = rango === '1a' ? 1 : rango === '5a' ? Math.min(5, anosTotales) : anosTotales;
  const porMeses = anosVista <= 1.5;
  const etiquetaX = (at: string) =>
    porMeses ? fechaEs({ month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(at)) : at.slice(0, 4);
  // Una marca por mes (o por año): el primer dato de cada uno, sin repetir
  // etiquetas cuando hay varios datos en el mismo mes o año.
  const marcasX = useMemo(() => {
    const largo = porMeses ? 7 : 4;
    return puntos.filter((p, i) => i === 0 || p.at.slice(0, largo) !== puntos[i - 1]!.at.slice(0, largo)).map((p) => p.at);
  }, [puntos, porMeses]);
  const estado = ESTADO[ind.estado];
  const fuente = h?.source ?? ind.fuente;

  const opciones: { value: Rango; label: string }[] = [
    { value: '1a', label: '1 año' },
    { value: '5a', label: '5 años' },
    ...(anosTotales > 5.5 ? [{ value: 'todo' as const, label: `${Math.round(anosTotales)} años` }] : []),
  ];

  return (
    <Ventana
      titulo={ind.nombre}
      subtitulo={`${ind.unidad} · ${FRECUENCIA[frecuencia].toLowerCase()} · ${fuente}`}
      onCerrar={onCerrar}
    >
      {/* El dato de ahora y su lectura */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-mono text-3xl font-extrabold leading-none tracking-tight text-primary">
            {ind.valor}
            {ind.valorUnidad && <span className="ml-1.5 font-sans text-sm font-semibold text-muted">{ind.valorUnidad}</span>}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            Dato de {fechaDato(ind.fecha, ind.frecuencia)}
            {ind.cambio && (
              <>
                {' · '}
                <span className="font-mono font-semibold text-secondary">{ind.cambio}</span> {ind.cambioLabel}
                {ind.anterior && ind.anteriorFecha && ` (antes ${ind.anterior}, ${fechaCorta(ind.anteriorFecha, ind.frecuencia)})`}
              </>
            )}
          </p>
        </div>
        <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-bold', estado.clase)}>
          <span className="h-2 w-2 rounded-full" style={{ background: estado.color }} aria-hidden="true" />
          {estado.texto} para el riesgo
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SegmentedControl<Rango> size="sm" options={opciones} value={rango} onChange={setRango} />
        <button
          type="button"
          aria-pressed={conBtc}
          onClick={() => setConBtc((v) => !v)}
          className={cx(
            'liquid-action inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors',
            conBtc ? '!text-sky-600 dark:!text-sky-300' : 'text-secondary',
          )}
        >
          <Bitcoin size={15} aria-hidden="true" />
          Comparar con BTC
        </button>
        {conBtc && btcQ.isLoading && <span className="text-[11px] text-muted">Cargando el precio…</span>}
        {conBtc && btcQ.isError && <span className="text-[11px] text-muted">El precio de BTC no está disponible ahora.</span>}
      </div>

      <div className="mt-3 h-64 min-w-0 sm:h-72">
        {q.isLoading ? (
          <Skeleton className="h-full" />
        ) : !h || puntos.length < 2 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 px-4 text-center">
            <p className="text-sm text-muted">El histórico no está disponible ahora mismo.</p>
            <button
              type="button"
              onClick={() => void q.refetch()}
              className="liquid-action inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-secondary"
            >
              <RefreshCw size={14} aria-hidden="true" />
              Reintentar
            </button>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={puntos} margin={{ top: 12, right: hayBtc ? 0 : 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={degradado} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
              <XAxis
                dataKey="at"
                ticks={marcasX}
                tickFormatter={etiquetaX}
                minTickGap={20}
                stroke="var(--text-muted)"
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
              />
              <YAxis
                yAxisId="macro"
                width={formato === 'usd-bn' || formato === 'miles' ? 64 : 48}
                tickFormatter={(v) => eje(Number(v))}
                domain={['auto', 'auto']}
                stroke="var(--text-muted)"
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
              />
              <Tooltip
                content={
                  <ChartTooltip
                    renderBody={(d) => (
                      <div>
                        <p className="font-mono text-base font-bold text-primary">{conUnidad(Number(d.value))}</p>
                        {typeof d.btc === 'number' && (
                          <p className="font-mono text-xs font-semibold" style={{ color: AZUL_BTC }}>
                            BTC {formatDirect(d.btc, { maximumFractionDigits: 0 })}
                          </p>
                        )}
                        <p className="text-xs text-muted">{fechaDato(String(d.at), frecuencia)}</p>
                      </div>
                    )}
                  />
                }
              />
              {(REFERENCIAS[ind.id] ?? []).map((r) => (
                <ReferenceLine
                  key={r.y}
                  yAxisId="macro"
                  y={r.y}
                  stroke="var(--text-muted)"
                  strokeDasharray="4 4"
                  ifOverflow="hidden"
                  label={{ value: r.texto, position: 'insideTopLeft', fill: 'var(--text-muted)', fontSize: 10 }}
                />
              ))}
              <Area
                yAxisId="macro"
                type="monotone"
                dataKey="value"
                stroke="#f59e0b"
                strokeWidth={2}
                fill={`url(#${degradado})`}
                dot={false}
                isAnimationActive={false}
              />
              {hayBtc && (
                <>
                  <YAxis
                    yAxisId="btc"
                    orientation="right"
                    scale="log"
                    domain={['auto', 'auto']}
                    width={56}
                    tickFormatter={(v) => formatDirect(Number(v), { compact: true, maximumFractionDigits: 0 })}
                    stroke={AZUL_BTC}
                    tick={{ fill: AZUL_BTC, fontSize: 10 }}
                  />
                  <Line
                    yAxisId="btc"
                    type="monotone"
                    dataKey="btc"
                    stroke={AZUL_BTC}
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {hayBtc && (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
            {ind.nombre} (eje izquierdo)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded" style={{ background: AZUL_BTC }} aria-hidden="true" />
            Precio de BTC (eje derecho, escala logarítmica)
          </span>
        </p>
      )}

      {/* Lo que dice el periodo elegido */}
      {resumen && (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          <Dato titulo="Máximo" valor={conUnidad(resumen.max.value)} detalle={fechaCorta(resumen.max.at, frecuencia)} />
          <Dato titulo="Mínimo" valor={conUnidad(resumen.min.value)} detalle={fechaCorta(resumen.min.at, frecuencia)} />
          <Dato titulo="Media" valor={conUnidad(resumen.media)} detalle={`${puntos.length} datos`} />
        </div>
      )}

      <p className="mt-4 text-sm leading-relaxed text-secondary">{ind.descripcion}</p>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        {ind.cadencia}. Fuente: {NOMBRE_FUENTE[fuente]}
        {fuente !== 'FRED' && '; si no responde, el mismo dato de FRED'}.
      </p>
    </Ventana>
  );
}

function Dato({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
      <p className="text-[11px] text-muted">{titulo}</p>
      <p className="truncate font-mono text-sm font-bold text-primary sm:text-base">{valor}</p>
      <p className="text-[10px] text-muted">{detalle}</p>
    </div>
  );
}
