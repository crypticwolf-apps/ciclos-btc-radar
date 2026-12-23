import { useMemo, useState, type ReactNode } from 'react';
import { usePriceHistory } from '@/hooks/useBitcoinMarketData';
import type { ChartRange, PricePoint } from '@/types/market';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { FreshnessTag, freshnessFromStatus } from '@/components/ui/FreshnessTag';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { cx, formatPercent } from '@/lib/format';
import { useCurrency } from '@/contexts/CurrencyContext';
import { downsamplePricePoints } from '@/lib/downsample';
// Gráfico propio y ligero: así la pantalla de inicio no descarga la librería de
// gráficos (~100 KB comprimidos) nada más abrir la app.
import { LightAreaChart } from '@/components/charts/LightAreaChart';
import { fechaEs, numeroEs } from '@/lib/intl';

const RANGES: { value: ChartRange; label: string }[] = [
  { value: '1', label: '1D' },
  { value: '7', label: '7D' },
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: '365', label: '1A' },
  { value: 'max', label: 'MÁX' },
];

/** «coingecko:chart» → «CoinGecko». */
const PROVEEDORES: Record<string, string> = { coingecko: 'CoinGecko', coinpaprika: 'CoinPaprika', binance: 'Binance', okx: 'OKX' };
const nombreProveedor = (p: string) => PROVEEDORES[p.split(':')[0]!] ?? p;

/** `cabecera`: lo que va encima del gráfico (en escritorio, el precio en vivo). */
export function PriceChartCard({ cabecera }: { cabecera?: ReactNode } = {}) {
  const [range, setRange] = useState<ChartRange>('30');
  const { currency, formatDirect } = useCurrency();
  const query = usePriceHistory(range, currency);
  const points = query.data?.data?.points ?? [];
  const renderPoints = useMemo(() => downsamplePricePoints(points, range === 'max' ? 900 : 1_200), [points, range]);
  const stats = useMemo(() => getStats(points), [points]);
  const meta = query.data?.meta.sources[0];
  const frescura = meta && (
    <FreshnessTag freshness={freshnessFromStatus(meta.status)} at={meta.fetchedAt} source={nombreProveedor(meta.provider)} />
  );

  const fmtAxisX = (timestamp: number) => fechaEs(range === '1'
    ? { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }
    : range === 'max'
      ? { year: 'numeric', timeZone: 'Europe/Madrid' }
      : { day: '2-digit', month: 'short', timeZone: 'Europe/Madrid' },
  ).format(new Date(timestamp));

  const fmtFull = (timestamp: number) =>
    fechaEs({ dateStyle: 'medium', timeStyle: range === '1' ? 'short' : undefined, timeZone: 'Europe/Madrid' }).format(new Date(timestamp));

  return (
    // Plegable, como todos los cuadros fuera de Inicio; la frescura y la moneda
    // se ven también plegado.
    <CollapsibleCard
      title="Precio de Bitcoin"
      titleClassName="text-primary"
      badge={
        <span className="flex items-center gap-2">
          {/* Con el precio en vivo encima, que ya lleva la suya, la del gráfico va
              al pie, junto a su fuente: dos «hace X» seguidos no se entendían. */}
          {!cabecera && frescura}
          <span className="rounded-lg bg-btc/10 px-2 py-1 text-[10px] font-bold uppercase text-btc">{currency}</span>
        </span>
      }
    >
      {cabecera && <div className="mb-4 border-b border-white/10 pb-4">{cabecera}</div>}
      <div role="group" aria-label="Rango temporal" className="liquid-control grid grid-cols-6 gap-0.5 rounded-xl p-1">
        {RANGES.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setRange(item.value)}
            aria-pressed={range === item.value}
            className={cx('min-h-10 min-w-0 rounded-[9px] px-0 text-[10px] font-bold min-[360px]:text-[11px]', range === item.value ? 'liquid-control-active text-white' : 'text-muted')}
          >
            {item.label}
          </button>
        ))}
      </div>

      {query.isLoading ? (
        // Mientras carga, lo mismo que ocupará: las cifras, el gráfico y la
        // línea de fechas. Antes solo el gráfico, y al cargar todo lo de debajo
        // bajaba de golpe unos 100 px.
        <div aria-hidden="true">
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {[0, 1, 2, 3].map((k) => (
              <Skeleton key={k} className="h-[59px] sm:h-[63px]" />
            ))}
          </div>
          <Skeleton className="mt-3 h-64 sm:h-80" />
          <div className="mt-2 h-[15px] sm:h-4" />
        </div>
      ) : query.isError ? (
        <div className="mt-3"><ErrorState message={query.error?.message ?? 'No se pudo cargar el histórico de precios.'} onRetry={() => query.refetch()} /></div>
      ) : points.length === 0 || !stats ? (
        <div className="mt-3 flex h-64 items-center justify-center rounded-2xl border border-dashed border-white/10 px-4 text-center text-sm text-muted">Dato no disponible para este rango.</div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <PriceStat label="Actual" value={formatDirect(stats.last.price)} />
            <PriceStat label="Inicio" value={formatDirect(stats.first.price)} />
            <PriceStat label="Máximo" value={formatDirect(stats.high.price)} />
            <PriceStat label="Mínimo" value={formatDirect(stats.low.price)} />
          </div>

          <LightAreaChart
            className="mt-3 h-64 min-w-0 sm:h-80"
            points={renderPoints}
            formatX={fmtAxisX}
            formatXFull={fmtFull}
            // Sin decimales y con hueco de sobra: en español el formato compacto
            // es «150 mil €».
            formatY={(value) => formatDirect(value, { compact: true, maximumFractionDigits: 0 })}
            formatYFull={(value) => formatDirect(value)}
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 px-1 text-[10px] text-muted sm:text-xs">
            <span>{fmtFull(stats.first.t)} → {fmtFull(stats.last.t)}</span>
            <span className={stats.change >= 0 ? 'text-bull' : 'text-bear'}>{formatPercent(stats.change)} en el periodo</span>
          </div>
        </>
      )}

      <p className="mt-3 px-1 text-[10px] text-muted sm:text-xs">
        Gráfico: {meta ? nombreProveedor(meta.provider) : 'proveedor de mercado'}
        {cabecera && frescura && <span className="ml-2 inline-block align-middle">{frescura}</span>}
        {range === 'max' && points.length > 0 ? ` · ${numeroEs().format(points.length)} cierres diarios; ${numeroEs().format(renderPoints.length)} puntos dibujados` : ''}
      </p>
    </CollapsibleCard>
  );
}

function getStats(points: PricePoint[]) {
  if (points.length === 0) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let high = first;
  let low = first;
  for (const point of points) {
    if (point.price > high.price) high = point;
    if (point.price < low.price) low = point;
  }
  return { first, last, high, low, change: ((last.price - first.price) / first.price) * 100 };
}

function PriceStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="liquid-subcard min-w-0 rounded-xl px-2.5 py-2.5">
      <p className="truncate font-mono text-sm font-extrabold tabular-nums text-primary sm:text-base lg:text-sm xl:text-base">{value}</p>
      <p className="mt-0.5 text-[10px] text-muted">{label}</p>
    </div>
  );
}
