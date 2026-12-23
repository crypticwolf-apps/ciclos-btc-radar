import { useMemo, useState } from 'react';
import { Bitcoin } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { diasTemperatura, hayTemperatura, useScoreHistory, type PhaseHistory } from '@/hooks/useScoreHistory';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { SegmentedControl } from '@/components/ui/Controls';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { useCurrency } from '@/contexts/CurrencyContext';
import { PHASES } from '@/data/phases';
import { PHASE_FROM_CODE } from '@/lib/cycle/phaseRule';
import { riesgoDe, scoreColor, scoreLabel } from '@/lib/score/opportunityScore';
import { cambioComparable, conHoy, type DailySnapshot } from '@/lib/score/snapshot';
import type { CyclePhaseId, OpportunityScore } from '@/types';
import { cx, formatDateEs, formatNumberEs } from '@/lib/format';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';

// =============================================================================
// La evolución, en dos tarjetas:
//
//   · Fase del ciclo desde 2018: reconstruida en el servidor día a día con las
//     MISMAS reglas y datos que la fase de hoy (precio, RSI, tendencia y Fear &
//     Greed de cada día). Está siempre, desde el primer día.
//   · Temperatura: los dos últimos años reconstruidos día a día en el
//     servidor con los bloques que tienen historia (ciclo, técnico,
//     sentimiento, recorrido y liquidez; derivados y red no la tienen) y, si
//     el servidor guarda la foto diaria (Redis), esos días con los siete. Se
//     calcula en la escala de oportunidad y se enseña, como el termómetro, en
//     su lectura de riesgo (0 = más favorable, 100 = riesgo máximo).
// =============================================================================

const DAY = 86_400_000;
/** «2026-10-03» a fecha legible, a mediodía UTC para no cambiar de día por la zona horaria. */
const dia = (day: string) => formatDateEs(`${day}T12:00:00Z`);
const diaDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const corto = (day: string) => {
  const [, m, d] = day.split('-');
  return `${Number(d)}/${Number(m)}`;
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesAño = (day: string) => `${MESES[Number(day.slice(5, 7)) - 1]} ${day.slice(2, 4)}`;

type Rango = '90' | '365' | 'todo';
const RANGOS: { value: Rango; label: string }[] = [
  { value: '90', label: '90 d' },
  { value: '365', label: '1 año' },
  { value: 'todo', label: 'Desde 2018' },
];

interface Tramo {
  fase: CyclePhaseId;
  desde: string;
  hasta: string;
  dias: number;
}

/** Tramos seguidos con la misma fase. */
function tramos(items: { day: string; fase: CyclePhaseId }[]): Tramo[] {
  const out: Tramo[] = [];
  for (const d of items) {
    const last = out[out.length - 1];
    if (last && last.fase === d.fase) {
      last.hasta = d.day;
      last.dias += 1;
    } else out.push({ fase: d.fase, desde: d.day, hasta: d.day, dias: 1 });
  }
  return out;
}

/** El momento actual: la temperatura y la fase en vivo, las del termómetro y la rueda. */
export interface Actual {
  opportunity: OpportunityScore;
  fase: CyclePhaseId;
  /** Precio de BTC en dólares. */
  precio: number | null;
}

/**
 * Las dos tarjetas de evolución, o solo una (`parte`) para repartirlas en
 * columnas. Con `actual`, el punto de hoy es el dato en vivo: «hoy» dice lo
 * mismo que el termómetro y la rueda de fases.
 */
export function ScoreHistoryCard({ parte, actual }: { parte?: 'fase' | 'temperatura'; actual?: Actual } = {}) {
  const q = useScoreHistory();
  const res = q.data?.data;

  if (q.isLoading) return <Skeleton className="h-40" />;

  // Sin respuesta (o sin la serie de fases), el cuadro sigue ahí con su aviso:
  // antes desaparecía sin más. La evolución de la temperatura, en cambio, no
  // sale si el servidor no guarda el histórico (sin Redis): no es un fallo.
  const reintentar = () => void q.refetch();
  const faseNoDisponible = (
    <CuadroNoDisponible title="La fase del ciclo, día a día" titleClassName="text-primary" fuente="histórico de precios" onRetry={reintentar}>
      La fase de cada día desde 2018 no está disponible ahora mismo. Vuelve sola en cuanto responda
      la fuente.
    </CuadroNoDisponible>
  );
  if (!res) {
    return (
      <>
        {parte !== 'temperatura' && faseNoDisponible}
        {parte !== 'fase' && (
          <CuadroNoDisponible title="Evolución de la temperatura" titleClassName="text-primary" fuente="histórico guardado" onRetry={reintentar}>
            El histórico de la temperatura no está disponible ahora mismo. Vuelve solo en cuanto
            responda el servidor.
          </CuadroNoDisponible>
        )}
      </>
    );
  }

  return (
    <>
      {parte !== 'temperatura' && (res.fases && res.fases.fases.length > 1 ? <PhaseHistoryCard h={res.fases} actual={actual} /> : faseNoDisponible)}
      {parte !== 'fase' && hayTemperatura(res) && (
        <ScoreCard
          days={
            actual
              ? conHoy(diasTemperatura(res), { ...actual.opportunity, fase: actual.fase, precio: actual.precio })
              : diasTemperatura(res)
          }
          bloquesHoy={actual?.opportunity.bloques ?? null}
        />
      )}
    </>
  );
}

// --- Fase del ciclo desde 2018 -------------------------------------------------

function PhaseHistoryCard({ h, actual }: { h: PhaseHistory; actual?: Actual }) {
  const { formatFromUsd } = useCurrency();
  const [rango, setRango] = useState<Rango>('365');
  const faseAhora = actual?.fase;
  const precioAhora = actual?.precio ?? null;

  const todos = useMemo(() => {
    const t0 = Date.parse(`${h.desde}T00:00:00Z`);
    const dias: { day: string; fase: CyclePhaseId; precio: number | null }[] = [...h.fases].map((code, i) => ({
      day: diaDe(t0 + i * DAY),
      fase: PHASE_FROM_CODE[code] ?? 'acumulacion',
      precio: h.precios[i] ?? null,
    }));
    // Hoy, la fase en vivo (la de la rueda): el servidor calcula cada día con
    // su cierre, y el de hoy aún no ha cerrado.
    if (faseAhora) {
      const hoy = diaDe(Date.now());
      const ultimo = dias[dias.length - 1];
      // Si el de hoy ya está, solo cambia su fase: su precio es el de la serie.
      if (ultimo?.day === hoy) dias[dias.length - 1] = { ...ultimo, fase: faseAhora };
      else if (!ultimo || ultimo.day < hoy) dias.push({ day: hoy, fase: faseAhora, precio: precioAhora ?? ultimo?.precio ?? null });
    }
    return dias;
  }, [h, faseAhora, precioAhora]);

  const vista = rango === 'todo' ? todos : todos.slice(-Number(rango));
  const segmentos = tramos(vista);
  // Una línea no necesita más de ~400 puntos; la franja usa todos los días.
  const paso = Math.max(1, Math.ceil(vista.length / 400));
  const puntos = vista.filter((_, i) => i % paso === 0 || i === vista.length - 1);
  const cambios = [...segmentos].reverse().slice(0, 5);
  const hoy = todos[todos.length - 1]!;

  // Marcas del eje X: una por año (desde 2018) o por mes, cada una en el primer
  // día de su periodo. Así nunca se repite una etiqueta, que es lo que pasaba
  // al dejar que el gráfico repartiera las marcas por su cuenta.
  const etiqueta = rango === 'todo' ? (d: string) => d.slice(0, 4) : mesAño;
  const primeras = puntos
    .filter((p, i) => i === 0 || etiqueta(p.day) !== etiqueta(puntos[i - 1]!.day))
    .map((p) => p.day);
  // Todos los años (desde 2018 caben de sobra: «2018» es corto). Los meses, como
  // mucho seis: «oct 25» es más ancho y doce no caben en un móvil.
  const cada = Math.ceil(primeras.length / (rango === 'todo' ? 12 : 6));
  const marcas = primeras.filter((_, i) => i % cada === 0);

  // Tiempo en cada fase dentro del periodo elegido, de más a menos.
  const reparto = Object.entries(
    vista.reduce<Record<string, number>>((acc, d) => ((acc[d.fase] = (acc[d.fase] ?? 0) + 1), acc), {}),
  ).sort((a, b) => b[1] - a[1]) as [CyclePhaseId, number][];

  return (
    <CollapsibleCard
      title="La fase del ciclo, día a día"
      titleClassName="text-primary"
      subtitle={`Desde ${dia(h.desde)} · hoy: ${PHASES[hoy.fase]?.nombre ?? hoy.fase}`}
      info="Cada día calculado con las mismas reglas que la fase de hoy y los datos de ese día: caída desde el máximo (mejor cierre hasta entonces), tendencia frente a la media de 30 días, RSI de 14 días y Fear & Greed. Empieza en febrero de 2018 porque es cuando empieza el índice de miedo y codicia."
    >
      <div className="space-y-3">
        <SegmentedControl options={RANGOS} value={rango} onChange={setRango} size="sm" />

        <div data-crece className="h-40 sm:h-52 lg:h-64">
          <ResponsiveContainer width="100%" height="100%">
            {/* Margen a los lados (y el mismo en la franja de abajo, para que sigan
                alineadas): la primera marca, «2018», cae en el primer día y sin él
                quedaba medio fuera. */}
            <LineChart data={puntos} margin={{ top: 6, right: 16, left: 16, bottom: 0 }}>
              <XAxis
                dataKey="day"
                stroke="var(--text-muted)"
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                tickFormatter={etiqueta}
                ticks={marcas}
                interval={0}
              />
              <YAxis hide scale="log" domain={['auto', 'auto']} />
              <Tooltip
                content={
                  <ChartTooltip
                    renderBody={(d) => {
                      const p = d as unknown as (typeof puntos)[number];
                      return (
                        <div className="space-y-0.5 text-xs">
                          <p className="text-[11px] text-muted">{dia(p.day)}</p>
                          {p.precio != null && <p className="font-bold text-primary">{formatFromUsd(p.precio)}</p>}
                          <p style={{ color: PHASES[p.fase]?.color }}>{PHASES[p.fase]?.nombre ?? p.fase}</p>
                        </div>
                      );
                    }}
                  />
                }
              />
              {/* Línea neutra: los colores son de las fases, y el naranja es el de la euforia. */}
              <Line type="monotone" dataKey="precio" stroke="var(--text-secondary)" strokeWidth={1.6} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Franja de fases, alineada con el gráfico: cada tramo ocupa lo que duró. */}
        <div className="-mt-1 mx-4 flex h-3 overflow-hidden rounded-full" role="img" aria-label="Fase del ciclo por días">
          {segmentos.map((t) => (
            <div
              key={t.desde}
              title={`${PHASES[t.fase]?.nombre ?? t.fase}: ${dia(t.desde)} – ${dia(t.hasta)}`}
              style={{ flexGrow: t.dias, background: PHASES[t.fase]?.color ?? '#94a3b8' }}
            />
          ))}
        </div>

        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
          {reparto.map(([fase, n]) => (
            <li key={fase} className="flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PHASES[fase]?.color }} />
              {PHASES[fase]?.nombre ?? fase} {Math.round((n / vista.length) * 100)}%
            </li>
          ))}
        </ul>

        <div>
          <p className="mb-1 text-[11px] font-semibold text-secondary">Últimos cambios</p>
          <ul className="space-y-1 text-[11px] text-muted">
            {cambios.map((t) => (
              <li key={t.desde} className="flex items-start gap-1.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: PHASES[t.fase]?.color }} />
                <span>
                  {dia(t.desde)}: {t !== segmentos[0] ? 'pasa a ' : rango === 'todo' ? 'empieza en ' : ''}
                  <span className="font-semibold text-secondary">{PHASES[t.fase]?.nombre ?? t.fase}</span>
                  {t === segmentos[0] && rango !== 'todo' ? ' (inicio del periodo)' : ''} · {formatNumberEs(t.dias)}{' '}
                  {t.dias === 1 ? 'día' : 'días'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </CollapsibleCard>
  );
}

// --- Score de Oportunidad --------------------------------------------------------

type RangoTemperatura = '90' | '365' | '730';
const RANGOS_TEMPERATURA: { value: RangoTemperatura; label: string }[] = [
  { value: '90', label: '90 d' },
  { value: '365', label: '1 año' },
  { value: '730', label: '2 años' },
];

function ScoreCard({ days, bloquesHoy }: { days: DailySnapshot[]; bloquesHoy: OpportunityScore['bloques'] | null }) {
  const last = days[days.length - 1];
  const reconstruidos = days.filter((d) => d.reconstruido).length;
  const desde = days[0];
  return (
    <CollapsibleCard
      title="Evolución de la temperatura"
      titleClassName="text-primary"
      subtitle={
        !desde
          ? 'Se calcula un punto al día'
          : reconstruidos > 0
            ? `Día a día desde el ${dia(desde.day)}, con datos reales de cada día`
            : `${formatNumberEs(days.length)} ${days.length === 1 ? 'día' : 'días'} guardados desde el ${dia(desde.day)}`
      }
      info={
        reconstruidos > 0
          ? 'Un punto por día, calculado igual que el termómetro con lo que se sabía ese día: precio, MVRV, Fear & Greed y liquidez (stablecoins, liquidez de la Fed y M2, desde el día en que se publicaron). Derivados y red no tienen historia gratuita, así que en los días pasados su peso se reparte entre los demás bloques; el punto de hoy es el del termómetro, con los siete. Los cambios a 7 y 30 días comparan con los mismos bloques a los dos lados. Se rehace sola cada pocas horas.'
          : 'Un punto por día con la temperatura de ese día, calculada igual que el termómetro.'
      }
    >
      {days.length < 2 || !last ? (
        <p className="text-xs leading-relaxed text-muted">
          El histórico de la temperatura acaba de empezar{last ? ` (hoy: ${riesgoDe(last.score)})` : ''}. Se añade un punto
          cada día; el gráfico aparece en cuanto haya dos.
        </p>
      ) : (
        <ScoreBody days={days} bloquesHoy={bloquesHoy} />
      )}
    </CollapsibleCard>
  );
}

/** El color del precio de BTC superpuesto, el mismo que en el histórico macro. */
const AZUL_BTC = '#38bdf8';

function ScoreBody({ days, bloquesHoy }: { days: DailySnapshot[]; bloquesHoy: OpportunityScore['bloques'] | null }) {
  const [rango, setRango] = useState<RangoTemperatura>('365');
  // El precio de BTC encima, de serie: la temperatura se lee frente a él.
  const [conBtc, setConBtc] = useState(true);
  const { formatFromUsd, formatCompactFromUsd } = useCurrency();
  const last = days[days.length - 1]!;
  const vista = days.slice(-Number(rango));
  // Una línea no necesita más de ~400 puntos.
  const paso = Math.max(1, Math.ceil(vista.length / 400));
  const puntos = vista
    .filter((_, i) => i % paso === 0 || i === vista.length - 1)
    .map((d) => ({
      ...d,
      riesgo: riesgoDe(d.score),
      // En escala logarítmica, un 0 no se puede dibujar: sin dato.
      precio: d.precio != null && d.precio > 0 ? d.precio : null,
      fecha: vista.length > 120 ? mesAño(d.day) : corto(d.day),
    }));
  // Cambio en lectura de riesgo: subir es a peor. Sin los bloques de hoy, el
  // cambio simple entre los dos puntos.
  const cambio = (dias: number) => {
    const c = bloquesHoy ? cambioComparable(days, bloquesHoy, dias) : cambioComparable(days, [], dias);
    return c == null ? null : -c;
  };
  // Sin precio en el tramo (sin la serie de la fase), ni botón ni línea.
  const hayPrecio = puntos.filter((p) => p.precio != null && p.precio > 0).length >= 2;
  const verBtc = conBtc && hayPrecio;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Delta etiqueta="Hoy" valor={riesgoDe(last.score)} />
        <Delta etiqueta="vs 7 días" cambio={cambio(7)} />
        <Delta etiqueta="vs 30 días" cambio={cambio(30)} />
      </div>

      {(days.length > 90 || hayPrecio) && (
        <div className="flex flex-wrap items-center gap-2">
          {days.length > 90 && (
            <SegmentedControl options={RANGOS_TEMPERATURA.filter((r) => r.value === '90' || days.length > Number(r.value) / 2)} value={rango} onChange={setRango} size="sm" />
          )}
          {hayPrecio && (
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
              Precio de BTC
            </button>
          )}
        </div>
      )}

      <div data-crece className="h-48 sm:h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={puntos} margin={{ top: 12, right: verBtc ? 0 : 8, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
            <XAxis dataKey="fecha" stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} minTickGap={24} />
            <YAxis domain={[0, 100]} ticks={[0, 35, 50, 65, 100]} stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} width={36} />
            {/* Por debajo de 35, contexto favorable; por encima de 65, riesgo elevado. */}
            <ReferenceLine y={35} stroke="#22c55e" strokeOpacity={0.35} strokeDasharray="4 4" />
            <ReferenceLine y={65} stroke="#ef4444" strokeOpacity={0.35} strokeDasharray="4 4" />
            <Tooltip
              content={
                <ChartTooltip
                  renderBody={(d) => {
                    const s = d as unknown as (typeof puntos)[number];
                    const fase = PHASES[s.fase];
                    return (
                      <div className="space-y-0.5 text-xs">
                        <p className="text-[11px] text-muted">{dia(s.day)}</p>
                        <p className="font-bold" style={{ color: scoreColor(s.score) }}>
                          {s.riesgo} · {scoreLabel(s.score)}
                        </p>
                        {verBtc && s.precio != null && (
                          <p className="font-mono font-semibold" style={{ color: AZUL_BTC }}>
                            BTC {formatFromUsd(s.precio)}
                          </p>
                        )}
                        {fase && <p style={{ color: fase.color }}>Fase: {fase.nombre}</p>}
                        <p className="text-muted">
                          {s.reconstruido ? `Con ${s.cobertura}% del peso (bloques con historia)` : `Confianza ${s.confianza}`}
                        </p>
                      </div>
                    );
                  }}
                />
              }
            />
            {/* El precio, debajo de la temperatura y más fino: acompaña, no tapa. */}
            {verBtc && (
              <>
                <YAxis
                  yAxisId="btc"
                  orientation="right"
                  scale="log"
                  domain={['auto', 'auto']}
                  width={48}
                  tickFormatter={(v) => formatCompactFromUsd(Number(v), { maximumFractionDigits: 0 })}
                  stroke={AZUL_BTC}
                  tick={{ fill: AZUL_BTC, fontSize: 10 }}
                />
                <Line
                  yAxisId="btc"
                  type="monotone"
                  dataKey="precio"
                  name="Precio de BTC"
                  stroke={AZUL_BTC}
                  strokeOpacity={0.85}
                  strokeWidth={1.5}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </>
            )}
            <Line
              type="monotone"
              dataKey="riesgo"
              name="Temperatura"
              stroke="#f59e0b"
              strokeWidth={2}
              isAnimationActive={false}
              dot={puntos.length <= 60 ? { r: 2.5, fill: '#f59e0b' } : false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Cifras en lectura de riesgo: subir es a peor (rojo) y bajar, a mejor (verde). */
function Delta({ etiqueta, valor, cambio }: { etiqueta: string; valor?: number; cambio?: number | null }) {
  const esCambio = valor === undefined;
  const mostrar = !esCambio ? String(valor) : cambio == null ? '—' : `${cambio > 0 ? '+' : ''}${cambio}`;
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-1.5 text-center">
      <p className="text-[10px] text-muted">{etiqueta}</p>
      <p
        className={cx(
          'font-mono text-sm font-bold',
          !esCambio ? '' : cambio == null ? 'text-muted' : cambio > 0 ? 'text-bear' : cambio < 0 ? 'text-bull' : 'text-secondary',
        )}
        style={!esCambio ? { color: scoreColor(riesgoDe(valor)) } : undefined}
      >
        {mostrar}
      </p>
    </div>
  );
}
