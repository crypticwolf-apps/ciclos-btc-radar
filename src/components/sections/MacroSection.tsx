import { Suspense, lazy, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  ChartLine,
  Droplets,
  Factory,
  Flame,
  Gauge,
  Landmark,
  Minus,
  type LucideIcon,
} from 'lucide-react';
import type { MacroIndicator, MarketData } from '@/types';
import type { MacroGroup, MacroSource } from '@/types/macro';
import { ChartCard } from '@/components/ui/Card';
import { CollapsibleCard, SubTitulo } from '@/components/ui/Collapsible';
import { MetricCard } from '@/components/ui/MetricCard';
import { FreshnessTag } from '@/components/ui/FreshnessTag';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { cx, formatNumberEs } from '@/lib/format';
import { dec } from '@/lib/numberEs';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';
import { ESTADO, FRECUENCIA, fechaDato } from './macroComun';

// El histórico solo se descarga al tocar una tarjeta.
const MacroHistorial = lazy(() => import('./MacroHistorial'));

// =============================================================================
// Análisis → ENTORNO MACRO.
//
// Diecinueve indicadores de EE. UU. agrupados por lo que explican: liquidez,
// inflación, política monetaria, empleo, crecimiento y condiciones financieras.
// Los de inflación, empleo y PIB salen de su fuente oficial (BLS y BEA) cuando
// responde, y si no del mismo dato en FRED. Cada tarjeta enseña su último dato
// publicado con su fecha REAL, la variación, la tendencia y cada cuánto se
// publica: un dato mensual se presenta como mensual, aunque se haya consultado
// hace un minuto. Al tocarla se abre su histórico.
//
// La lectura (punto de color) dice si ese dato, ahora, favorece o perjudica a
// los activos de riesgo. Por qué está cada indicador y cómo se interpreta vive
// en Ajustes → Información.
// =============================================================================

const GRUPOS: { id: MacroGroup; titulo: string; nota: string; icon: LucideIcon }[] = [
  {
    id: 'liquidez',
    titulo: 'Liquidez',
    nota: 'El dinero que circula: cuando crece, suele empujar a los activos de riesgo.',
    icon: Droplets,
  },
  {
    id: 'inflacion',
    titulo: 'Inflación',
    nota: 'Si cede, la Fed gana margen para bajar los tipos.',
    icon: Flame,
  },
  {
    id: 'politica',
    titulo: 'Política monetaria y tipos',
    nota: 'El precio del dinero y lo que descuenta la curva.',
    icon: Landmark,
  },
  {
    id: 'empleo',
    titulo: 'Empleo',
    nota: 'Un mercado laboral que se enfría alivia a la Fed; uno que se rompe, asusta.',
    icon: Briefcase,
  },
  {
    id: 'crecimiento',
    titulo: 'Crecimiento y actividad',
    nota: 'Cómo va la economía real.',
    icon: Factory,
  },
  {
    id: 'condiciones',
    titulo: 'Condiciones financieras y riesgo',
    nota: 'Crédito, volatilidad y dólar: el apetito por el riesgo.',
    icon: Gauge,
  },
];

const NOMBRE_CORTO_FUENTE: Record<MacroSource, string> = {
  FRED: 'FRED · Reserva Federal de San Luis',
  BLS: 'BLS · Estadísticas Laborales',
  BEA: 'BEA · Análisis Económico',
};

interface SectionProps {
  data: MarketData;
  /** Solo una de sus dos tarjetas, para repartirlas en columnas en escritorio. */
  parte?: 'tablero' | 'liquidez';
}

export function MacroSection({ data, parte }: SectionProps) {
  const { macro } = data;
  const chart = macro.chart;

  if (!chart && macro.indicadores.length === 0) {
    if (parte === 'liquidez') return null;
    return (
      <CuadroNoDisponible title="Entorno macro" fuente="Reserva Federal (FRED)">
        Las series de la Reserva Federal (FRED) no están accesibles ahora mismo. No se muestra un
        tablero de ejemplo: vuelve solo en cuanto respondan.
      </CuadroNoDisponible>
    );
  }

  if (parte === 'liquidez' && !chart) return null;
  const enContraccion = chart ? chart.points.filter((p) => p.value < chart.reference).length : 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      {parte !== 'liquidez' && <MacroBoard macro={macro} frescura={data.frescura.macro} />}

      {chart && parte !== 'tablero' && (
      <ChartCard
        title="El ciclo de liquidez (M2)"
        subtitle={`${chart.unit} · dato mensual de la Reserva Federal (FRED), hasta ${chart.points[chart.points.length - 1]?.period ?? '—'}`}
        info="Variación interanual de la masa monetaria M2 de EE. UU. Cuando la liquidez se expande, los activos de riesgo suelen encontrar mejor terreno; cuando se contrae, ocurre lo contrario. Describe el entorno, no predice el precio."
      >
        <div data-crece className="h-64 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart.points} margin={{ top: 16, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
              {/* En horizontal y solo las fechas que caben: giradas y una de cada
                  dos se pisaban en el móvil. */}
              <XAxis dataKey="period" stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} interval="preserveStartEnd" minTickGap={14} />
              <YAxis stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} width={38} tickFormatter={(v) => `${formatNumberEs(v, 1)}%`} />
              <Tooltip content={<ChartTooltip titleKey="period" formatter={(v) => `${formatNumberEs(v, 2)}%`} />} />
              <ReferenceLine y={chart.reference} stroke="var(--text-muted)" strokeWidth={1.5} strokeDasharray="4 4" label={{ value: chart.referenceLabel, fill: 'var(--text-muted)', fontSize: 11, position: 'insideBottomRight' }} />
              <Line
                type="monotone"
                dataKey="value"
                name={chart.label}
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={(props) => {
                  const { cx: x, cy, payload, index } = props;
                  // Sin parpadeo: dentro de un SVG obliga a repintar el gráfico entero en cada fotograma.
                  if (payload.current) return <circle key={index} cx={x} cy={cy} r={6} fill="#f59e0b" stroke="#fff" strokeWidth={2} />;
                  return <circle key={index} cx={x} cy={cy} r={2.5} fill="#f59e0b" />;
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Extremos REALES de la propia serie, no cifras de referencia. */}
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          <MetricCard
            label="Máximo del periodo"
            value={`${dec(Math.max(...chart.points.map((p) => p.value)), 1)}%`}
          />
          <MetricCard
            label="Mínimo del periodo"
            value={`${dec(Math.min(...chart.points.map((p) => p.value)), 1)}%`}
          />
          <MetricCard
            label="Meses en contracción"
            value={String(enContraccion)}
            sub={`de ${chart.points.length}`}
            // La liquidez que cae pesa sobre los activos de riesgo; que no caiga nunca, acompaña.
            tone={enContraccion === 0 ? 'bull' : 'bear'}
          />
        </div>
      </ChartCard>
      )}
    </div>
  );
}

// --- Tablero -----------------------------------------------------------------

function MacroBoard({ macro, frescura }: { macro: MarketData['macro']; frescura: MarketData['frescura']['macro'] }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const favor = macro.indicadores.filter((i) => i.estado === 'positivo').length;
  const contra = macro.indicadores.filter((i) => i.estado === 'negativo').length;
  const fuentes = (['FRED', 'BLS', 'BEA'] as const).filter((f) => macro.indicadores.some((i) => i.fuente === f));
  const elegido = abierto ? macro.indicadores.find((i) => i.id === abierto) ?? null : null;

  return (
    <CollapsibleCard
      id="entorno-macro"
      title="Entorno macro"
      subtitle="Liquidez, inflación, tipos, empleo, crecimiento y riesgo · toca una tarjeta para ver su histórico"
      badge={
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[11px] font-semibold">
            <span className="text-emerald-700 dark:text-bull">{favor} a favor</span>
            <span className="text-muted"> · </span>
            <span className="text-red-700 dark:text-bear">{contra} en contra</span>
          </span>
          <FreshnessTag
            freshness={frescura?.reserva ? 'retrasado' : 'al-dia'}
            at={macro.actualizado}
            source={fuentes.map((f) => NOMBRE_CORTO_FUENTE[f]).join(' · ')}
          />
        </span>
      }
    >
      {/* Si una columna alarga la tarjeta, crecen las fichas y sus gráficas, no
          un hueco al pie. */}
      <div data-crece className="macro-grupos">
        <div className="macro-grupos-in">
          {GRUPOS.map((g) => {
            const items = macro.indicadores.filter((i) => i.grupo === g.id);
            if (items.length === 0) return null;
            const Icon = g.icon;
            return (
              <section key={g.id} aria-label={g.titulo} className="macro-grupo">
                <SubTitulo className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-secondary">
                  <Icon size={14} aria-hidden="true" className="text-btc" />
                  {g.titulo}
                </SubTitulo>
                <p className="mb-2.5 mt-0.5 text-[11px] leading-snug text-muted">{g.nota}</p>
                <div className="macro-fichas" data-n={items.length}>
                  {items.map((ind) => (
                    <MacroTile key={ind.id} ind={ind} onAbrir={() => setAbierto(ind.id)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {macro.faltan.length > 0 && (
        <p className="mt-4 text-[11px] leading-relaxed text-muted">
          Sin dato ahora mismo: {macro.faltan.map((f) => f.nombre).join(', ')}. Se vuelve a pedir
          sola; no se enseña una cifra de relleno mientras tanto.
        </p>
      )}

      {elegido && (
        <Suspense fallback={null}>
          <MacroHistorial ind={elegido} onCerrar={() => setAbierto(null)} />
        </Suspense>
      )}
    </CollapsibleCard>
  );
}

function MacroTile({ ind, onAbrir }: { ind: MacroIndicator; onAbrir: () => void }) {
  const estado = ESTADO[ind.estado];
  const Arrow = ind.cambioSigno > 0 ? ArrowUp : ind.cambioSigno < 0 ? ArrowDown : Minus;
  const valor = `${ind.valor}${ind.valorUnidad ? ` ${ind.valorUnidad}` : ''}`;

  // Estrecha (dos por fila en el móvil), en vertical; ancha (sola en su fila o
  // con sitio de sobra), en horizontal, con la gráfica a la derecha: la regla
  // está en index.css (.macro-ficha) y la decide el ancho de la propia ficha.
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-haspopup="dialog"
      aria-label={`${ind.nombre}: ${valor}, ${fechaDato(ind.fecha, ind.frecuencia)}. Lectura ${estado.texto.toLowerCase()}. Ver su histórico`}
      className="macro-ficha group flex min-w-0 flex-col rounded-2xl border border-white/10 bg-white/5 p-3.5 text-left transition-colors hover:border-orange-400/50 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 sm:p-4"
    >
      <span className="macro-ficha-in">
        <span className="mf-cab block">
          <span className="flex w-full items-start justify-between gap-2">
            <span className="min-w-0 break-words text-[13px] font-bold leading-snug text-primary">{ind.nombre}</span>
            <ChartLine
              size={15}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-muted transition-colors group-hover:text-btc group-focus-visible:text-btc"
            />
          </span>
          <span className={cx('mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold', estado.clase)}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: estado.color }} aria-hidden="true" />
            {estado.texto}
          </span>
        </span>

        <span className="mf-valor block whitespace-nowrap font-mono text-[1.6rem] font-extrabold leading-none tracking-tight text-primary">
          {ind.valor}
          {ind.valorUnidad && (
            <span className="ml-1 font-sans text-xs font-semibold tracking-normal text-muted">{ind.valorUnidad}</span>
          )}
        </span>

        <SparkArea values={ind.spark} color={estado.color} />

        {ind.cambio ? (
          <span className="mf-cambio mt-2 flex items-center gap-1 text-[11px] leading-tight text-secondary" title={`${ind.cambio} ${ind.cambioLabel}`}>
            <Arrow size={12} aria-hidden="true" className="shrink-0" />
            <span className="font-mono font-semibold">{ind.cambio}</span>
          </span>
        ) : (
          <span className="mf-cambio" />
        )}
        <span className="mf-pie mt-1 block text-[10px] leading-tight text-muted">
          {FRECUENCIA[ind.frecuencia]} · {fechaDato(ind.fecha, ind.frecuencia)} · {ind.fuente}
        </span>
      </span>
    </button>
  );
}

/**
 * Minigráfica de área a todo el ancho de la ficha: la línea se estira con la
 * ficha (sin deformar el trazo) y el último punto va encima, en HTML, para que
 * siga siendo redondo.
 */
function SparkArea({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="mf-grafica" aria-hidden="true" />;
  const W = 100;
  const H = 40;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * W;
  const y = (v: number) => (max === min ? H / 2 : 3 + (1 - (v - min) / span) * (H - 6));
  const linea = values.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const ultimo = y(values[values.length - 1]!);

  return (
    <span className="mf-grafica" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <polygon points={`0,${H} ${linea} ${W},${H}`} fill={color} opacity={0.13} />
        <polyline
          points={linea}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className="absolute right-0 h-2 w-2 -translate-y-1/2 translate-x-1/2 rounded-full ring-2 ring-[var(--bg-base)]"
        style={{ top: `${(ultimo / H) * 100}%`, background: color }}
      />
    </span>
  );
}
