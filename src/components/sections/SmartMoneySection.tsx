import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { memo, useMemo } from 'react';
import type { MarketData } from '@/types';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useLiveSpot } from '@/hooks/useRealtime';
import { useEnVista } from '@/hooks/useEnVista';
import { ChartCard } from '@/components/ui/Card';
import { FreshnessTag } from '@/components/ui/FreshnessTag';
import { formatDateEs } from '@/lib/format';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { Building2, Users, TrendingDown } from 'lucide-react';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';

interface SectionProps {
  data: MarketData;
}

const FUENTE: Record<string, string> = {
  'blockchain.com:flow': 'Blockchain.com',
  'coinmetrics:flow': 'Coin Metrics',
};

/**
 * Qué mide la línea de las ballenas con cada fuente. Blockchain.com da el valor
 * movido on-chain; Coin Metrics no lo da gratis, y su respaldo es el valor que
 * sale de los exchanges hacia carteras propias.
 */
const PROXY: Record<string, { titulo: string; corto: string; info: string }> = {
  'blockchain.com:flow': {
    titulo: 'Valor grande liquidado',
    corto: 'valor grande liquidado',
    info: 'valor liquidado on-chain',
  },
  'coinmetrics:flow': {
    titulo: 'Salidas de los exchanges',
    corto: 'salidas de los exchanges',
    info: 'valor que sale de los exchanges hacia carteras propias',
  },
};

/** Con el dato on-chain de hace más de dos días, el precio de ahora ya no es de su mismo momento. */
const RECIENTE_MS = 2 * 86_400_000;

export function SmartMoneySection({ data }: SectionProps) {
  const flow = data.whaleFlow;
  const fuente = flow ? (FUENTE[flow.source] ?? flow.source) : 'Blockchain.com';
  const proxy = PROXY[flow?.source ?? ''] ?? PROXY['blockchain.com:flow']!;
  const signals = deriveSignals(data, proxy.corto);
  const reciente = flow != null && Date.now() - Date.parse(flow.observedAt) <= RECIENTE_MS;

  if (data.whaleTimeline.length === 0) {
    return (
      <CuadroNoDisponible title="Divergencia on-chain" fuente="series on-chain">
        Ningún proveedor de series on-chain ha respondido. Vuelve sola en cuanto lo haga; no se
        muestra una divergencia de ejemplo mientras tanto.
      </CuadroNoDisponible>
    );
  }

  return (
    <ChartCard
      title="Divergencia on-chain"
      subtitle={`${proxy.titulo} (ballenas) frente a direcciones activas (retail), indexados a 100 · dato diario${flow ? `, último día: ${formatDateEs(flow.observedAt)}` : ''}`}
      info={`Series DIARIAS de ${fuente}: la fuente publica un dato al día y el servidor lo revisa cada hora; si una fuente se queda atrás, se usa la otra. 🐋 = ${proxy.info} (media móvil de 30 días); 👤 = direcciones activas (media de 14 días); un punto por semana, y el precio de cada punto es el de su mismo día${reciente ? ' (en el último, el de ahora)' : ''}. Cuando las dos líneas se separan mientras el precio cae, suele reflejar monedas pasando de manos débiles a manos fuertes.`}
      badge={
        flow ? (
          <FreshnessTag
            freshness={flow.reserva ? 'cache' : 'diario'}
            at={flow.observedAt}
            source={`${fuente} · un dato al día`}
          />
        ) : undefined
      }
    >
      {/* Señales derivadas de la actividad on-chain real de las últimas semanas. */}
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <SignalCard
          icon={<Building2 size={16} />}
          color="#22c55e"
          title="Acumulación institucional"
          status={signals.acumulacion.status}
          detail={signals.acumulacion.detail}
        />
        <SignalCard
          icon={<Users size={16} />}
          color="#ef4444"
          title="Pánico retail"
          status={signals.retail.status}
          detail={signals.retail.detail}
        />
        <SignalCard
          icon={<TrendingDown size={16} />}
          color="#f59e0b"
          title="Distribución"
          status={signals.distribucion.status}
          detail={signals.distribucion.detail}
        />
      </div>

      <LiveDivergenceChart
        base={data.whaleTimeline}
        fallbackPrice={data.bitcoin.precio}
        enVivo={reciente}
        ballenas={proxy.corto}
      />
    </ChartCard>
  );
}

/**
 * El gráfico con el precio de ahora en el punto «Actual», EN VIVO: se redibuja
 * con cada precio que llega (cada medio segundo) y con su valor exacto. Va
 * aparte de la sección para que con cada precio solo se redibuje el gráfico,
 * no las tarjetas de señales, que dependen de datos diarios.
 */
function LiveDivergenceChart({
  base,
  fallbackPrice,
  enVivo,
  ballenas,
}: {
  base: MarketData['whaleTimeline'];
  fallbackPrice: number;
  /** Si el dato on-chain es de hace más de dos días, el último punto se queda con el precio de su día. */
  enVivo: boolean;
  ballenas: string;
}) {
  // Solo mientras se ve: fuera de la pantalla no tiene sentido redibujarlo.
  const [ref, visible] = useEnVista<HTMLDivElement>();
  const spot = useLiveSpot(visible);
  const precio = spot.ticker?.priceUsd ?? fallbackPrice;
  const timeline = useMemo(
    () => (enVivo ? base.map((p) => (p.current && precio > 0 ? { ...p, price: precio / 1000 } : p)) : base),
    [base, precio, enVivo],
  );
  return (
    <div ref={ref}>
      <DivergenceChart timeline={timeline} ballenas={ballenas} />
    </div>
  );
}

// Configuración fija del gráfico, creada UNA vez: se redibuja con cada precio
// (dos veces por segundo) y un objeto nuevo en cada pasada obliga a Recharts a
// recalcular ejes y escalas aunque no hayan cambiado.
const MARGEN = { top: 16, right: 16, left: 4, bottom: 8 };
const TICK = { fill: 'var(--text-muted)', fontSize: 11 };
const DOMINIO_INDICE: [number, number] = [40, 140];
const DOMINIO_PRECIO: ['auto', 'auto'] = ['auto', 'auto'];
const PUNTO_BALLENAS = { fill: '#22c55e', r: 4 };
const PUNTO_RETAIL = { fill: '#ef4444', r: 4 };
const PUNTO_PRECIO = { fill: '#f59e0b', r: 3 };

// Sin animación de entrada: con un precio nuevo cada medio segundo volvía a
// empezar antes de terminar, y Recharts no llegaba a pintar los puntos.
const DivergenceChart = memo(function DivergenceChart({
  timeline,
  ballenas,
}: {
  timeline: MarketData['whaleTimeline'];
  ballenas: string;
}) {
  const { formatFromUsd } = useCurrency();
  const tooltip = useMemo(
    () => (
      <ChartTooltip
        titleKey="period"
        renderBody={(d) => (
          <div className="space-y-0.5 text-sm">
            <p className="text-bull">🐋 Ballenas: {String(d.whaleBalance)}%</p>
            <p className="text-bear">👤 Retail: {String(d.retailBalance)}%</p>
            <p className="text-btc">
              {d.current ? 'Precio ahora' : 'Precio'}: {formatFromUsd(Number(d.price) * 1000)}
            </p>
          </div>
        )}
      />
    ),
    [formatFromUsd],
  );
  return (
    <div className="mt-4">
      <div data-crece className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={timeline} margin={MARGEN}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
          <XAxis dataKey="period" stroke="var(--text-muted)" tick={TICK} />
          <YAxis yAxisId="indice" stroke="var(--text-muted)" tick={TICK} domain={DOMINIO_INDICE} width={36} />
          {/* El precio va en miles de dólares: con su propio eje (oculto) no se
              sale del gráfico cuando BTC pasa de 140.000. */}
          <YAxis yAxisId="precio" hide domain={DOMINIO_PRECIO} />
          <Tooltip content={tooltip} />
          <Line yAxisId="indice" type="monotone" dataKey="whaleBalance" name="Ballenas" stroke="#22c55e" strokeWidth={2.5} dot={PUNTO_BALLENAS} isAnimationActive={false} />
          <Line yAxisId="indice" type="monotone" dataKey="retailBalance" name="Retail" stroke="#ef4444" strokeWidth={2.5} dot={PUNTO_RETAIL} isAnimationActive={false} />
          <Line yAxisId="precio" type="monotone" dataKey="price" name="Precio" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" dot={PUNTO_PRECIO} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      </div>
      <Leyenda ballenas={ballenas} />
    </div>
  );
});

/** Qué es cada línea: sin leyenda, tres colores sin nombre. */
function Leyenda({ ballenas }: { ballenas: string }) {
  const items = [
    { color: '#22c55e', texto: 'Ballenas', detalle: ballenas },
    { color: '#ef4444', texto: 'Retail', detalle: 'direcciones activas' },
    { color: '#f59e0b', texto: 'Precio de BTC', detalle: 'escala propia', discontinua: true },
  ];
  return (
    <ul className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px]">
      {items.map((i) => (
        <li key={i.texto} className="flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true" className="shrink-0">
            <line x1="0" y1="3" x2="18" y2="3" stroke={i.color} strokeWidth="2.5" strokeDasharray={i.discontinua ? '4 3' : undefined} />
          </svg>
          <span className="font-semibold text-secondary">{i.texto}</span>
          <span className="text-muted">· {i.detalle}</span>
        </li>
      ))}
    </ul>
  );
}

interface SignalState {
  status: string;
  detail: string;
}

/**
 * Deriva el estado de las tarjetas a partir de la divergencia on-chain real
 * (primer vs último punto del timeline).
 */
function deriveSignals(
  data: MarketData,
  ballenas: string,
): {
  acumulacion: SignalState;
  retail: SignalState;
  distribucion: SignalState;
} {
  const tl = data.whaleTimeline;
  const first = tl[0];
  const last = tl[tl.length - 1];
  const whaleChg = first && last ? last.whaleBalance - first.whaleBalance : 0;
  const retailChg = first && last ? last.retailBalance - first.retailBalance : 0;
  const live = data.source === 'live';
  const pct = (v: number) => `${v >= 0 ? '+' : ''}${v}%`;

  const acumulacion: SignalState =
    whaleChg >= 3
      ? { status: 'Activa', detail: `Crecen las ${ballenas === 'salidas de los exchanges' ? 'salidas de los exchanges' : 'transferencias grandes'}: manos fuertes activas.` }
      : whaleChg <= -3
        ? { status: 'Débil', detail: 'Menos movimiento de grandes tenedores en la ventana.' }
        : { status: 'Neutral', detail: 'Actividad de grandes transferencias estable.' };

  const retail: SignalState =
    retailChg <= -3
      ? { status: 'Elevado', detail: 'Caen las direcciones activas: el retail se retira.' }
      : retailChg >= 3
        ? { status: 'Bajo', detail: 'Suben las direcciones activas: vuelve el minorista.' }
        : { status: 'Moderado', detail: 'Participación minorista sin grandes cambios.' };

  const distribucion: SignalState =
    whaleChg <= -3
      ? { status: 'Alta', detail: 'Señales de salida de manos fuertes.' }
      : whaleChg >= 3
        ? { status: 'Baja', detail: 'Pocas señales de venta masiva de manos fuertes.' }
        : { status: 'Media', detail: 'Sin sesgo claro de acumulación ni distribución.' };

  if (live) {
    acumulacion.detail = `On-chain: ${pct(whaleChg)} en ${ballenas} (ventana reciente).`;
    retail.detail = `On-chain: ${pct(retailChg)} en direcciones activas (proxy retail).`;
  }

  return { acumulacion, retail, distribucion };
}

function SignalCard({
  icon,
  color,
  title,
  status,
  detail,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  status: string;
  detail: string;
}) {
  return (
    <div className="liquid-subcard rounded-xl p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
          <span className="shrink-0" style={{ color }}>{icon}</span>
          <span className="truncate">{title}</span>
        </span>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ background: `${color}1f`, color, border: `1px solid ${color}44` }}
        >
          {status}
        </span>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-muted">{detail}</p>
    </div>
  );
}
