import { Activity, Gauge, Layers } from 'lucide-react';
import { useOnchainMetrics } from '@/hooks/useOnchainMetrics';
import type { CycleOnchain, OnchainMetric, StablecoinLiquidity } from '@/types/onchain';
import { statusLabel, type SourceMeta } from '@/types/api';
import { useCurrency } from '@/contexts/CurrencyContext';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { cx, formatNumberEs, formatPercent, timeAgo, formatDateEs } from '@/lib/format';
import { dec } from '@/lib/numberEs';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';

// =============================================================================
// Sección on-chain: métricas reales de la red y de valoración del ciclo.
//
// Fuentes (todas gratuitas, sin clave y atribuidas en la propia tarjeta):
//   Coin Metrics Community → MVRV, NUPL, Puell, hashrate, tx/día, direcciones.
//   DefiLlama              → liquidez en stablecoins.
//   mempool.space          → progreso del halving.
//
// Son datos DIARIOS: cada tarjeta muestra su fecha real de observación y nunca
// se etiquetan como "en vivo".
// =============================================================================

const DEFINICIONES: Record<string, string> = {
  hashrate:
    'Potencia de cómputo total que asegura la red. Más hashrate = más seguridad y más convicción de los mineros.',
  txPerDay: 'Transacciones confirmadas al día.',
  activeAddresses: 'Direcciones únicas activas al día; mide la amplitud de uso de la red.',
  supply: 'Bitcoins en circulación, de un máximo de 21 millones.',
};

const STATUS_DOT: Record<string, string> = {
  live: 'bg-emerald-500',
  cached: 'bg-sky-500',
  stale: 'bg-amber-500',
  unavailable: 'bg-red-500',
  locked: 'bg-zinc-500',
};

function fmtValue(m: OnchainMetric): string {
  switch (m.unit) {
    case 'EH/s':
      return formatNumberEs(m.value, 0);
    case 'tx':
    case 'dir.':
    case 'BTC':
      return formatNumberEs(Math.round(m.value));
    default:
      return formatNumberEs(m.value, 2);
  }
}

function FreshnessBadge({ meta, daily }: { meta: SourceMeta | undefined; daily?: boolean }) {
  if (!meta) return null;
  // Un dato diario no se anuncia como "en vivo" aunque la petición sea reciente.
  const label = daily && (meta.status === 'live' || meta.status === 'cached') ? 'Diario' : statusLabel(meta.status);
  const ago = meta.fetchedAt ? ` · consultado ${timeAgo(new Date(meta.fetchedAt))}` : '';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" title={`Fuente: ${meta.provider}`}>
      <span className={cx('h-2 w-2 rounded-full', STATUS_DOT[meta.status] ?? 'bg-zinc-500')} aria-hidden="true" />
      {label}
      {ago}
    </span>
  );
}

function MetricTile({ m }: { m: OnchainMetric }) {
  const def = DEFINICIONES[m.id] ?? '';
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      {/* La etiqueta ocupa su propia línea: en media pantalla, «Transacciones
          /día» y la variación no caben en la misma fila, y al apretarse el
          icono de ayuda quedaba DEBAJO del porcentaje y no se podía pulsar. */}
      <span className="flex items-center gap-1 text-[11px] font-semibold leading-tight text-secondary sm:text-xs">
        <span className="min-w-0 break-words">{m.label}</span>
        {def && <InfoTooltip text={def} />}
      </span>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-[clamp(0.85rem,3.6vw,1.25rem)] font-bold leading-none text-primary">
          {fmtValue(m)}
        </span>
        {m.changePct != null && (
          <span className={cx('font-mono text-[11px]', m.changePct >= 0 ? 'text-bull' : 'text-bear')}>
            {formatPercent(m.changePct)}
          </span>
        )}
      </div>
      <div className="mt-1 text-[10px] leading-tight text-muted">
        {m.unit} · {formatDateEs(m.observedAt)}
      </div>
    </div>
  );
}

/** Barra de posición de una métrica dentro de un rango histórico conocido. */
function RangeBar({ value, min, max, zones }: { value: number; min: number; max: number; zones: string }) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="mt-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-btc transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-[10px] leading-tight text-muted">{zones}</p>
    </div>
  );
}

function CycleValuation({ cycle, meta }: { cycle: CycleOnchain; meta: SourceMeta | undefined }) {
  const { formatCompactFromUsd } = useCurrency();
  return (
    <CollapsibleCard
      title="Valoración del ciclo"
      icon={<Gauge size={20} aria-hidden="true" />}
      info="Compara el precio de mercado con el precio al que se movieron por última vez las monedas. Ayuda a situar el ciclo, pero no predice el precio."
      badge={<FreshnessBadge meta={meta} daily />}
    >

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex items-center gap-1 text-xs font-semibold text-secondary">
            MVRV
            <InfoTooltip text="Capitalización de mercado dividida entre la capitalización realizada. Por debajo de 1 el mercado cotiza bajo su coste medio; por encima de 3,5 suele indicar sobrecalentamiento." />
          </div>
          <div className="mt-0.5 font-mono text-[clamp(0.9rem,4vw,1.5rem)] font-bold text-primary">{dec(cycle.mvrv, 2)}</div>
          <RangeBar value={cycle.mvrv} min={0.5} max={4} zones="0,5 — suelo histórico · 1 — coste medio · 3,5+ — sobrecalentado" />
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex items-center gap-1 text-xs font-semibold text-secondary">
            NUPL
            <InfoTooltip text="Beneficio latente del conjunto del mercado, como fracción de su capitalización. Se deriva del MVRV (1 − 1/MVRV). Negativo = el mercado pierde de media." />
          </div>
          <div className="mt-0.5 font-mono text-[clamp(0.9rem,4vw,1.5rem)] font-bold text-primary">
            {dec(cycle.nupl * 100, 1)}%
          </div>
          <RangeBar value={cycle.nupl} min={-0.3} max={0.75} zones="Negativo — capitulación · 0,5+ — euforia histórica" />
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex items-center gap-1 text-xs font-semibold text-secondary">
            Capitalización realizada
            <InfoTooltip text="Valor de todas las monedas al precio de su último movimiento en cadena. Aproxima el coste agregado del mercado." />
          </div>
          {/* Suelo más bajo que el resto: es el único valor largo del bloque
              («901,6 mil M€») y a 320 px no cabía por tres píxeles. */}
          <div className="mt-0.5 font-mono text-[clamp(0.8rem,3.4vw,1.5rem)] font-bold text-primary">
            {formatCompactFromUsd(cycle.realizedCapUsd)}
          </div>
          <p className="mt-1 text-[11px] leading-tight text-muted">
            frente a {formatCompactFromUsd(cycle.marketCapUsd)} de capitalización de mercado
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex items-center gap-1 text-xs font-semibold text-secondary">
            Puell Multiple
            <InfoTooltip text="Ingresos diarios de los mineros por emisión frente a su media de 365 días. Valores bajos han coincidido con zonas de suelo; altos, con techos." />
          </div>
          {cycle.puell == null ? (
            <p className="mt-2 text-xs text-muted">Dato no disponible.</p>
          ) : (
            <>
              <div className="mt-0.5 font-mono text-[clamp(0.9rem,4vw,1.5rem)] font-bold text-primary">{dec(cycle.puell, 2)}</div>
              <RangeBar value={cycle.puell} min={0.3} max={4} zones="&lt;0,5 — mineros exprimidos · &gt;4 — emisión muy rentable" />
            </>
          )}
        </div>
      </div>

      <p className="mt-3 text-[11px] text-muted">Dato diario del {formatDateEs(cycle.observedAt)}.</p>
    </CollapsibleCard>
  );
}

function LiquidityCard({ liquidity, meta }: { liquidity: StablecoinLiquidity; meta: SourceMeta | undefined }) {
  const { formatCompactFromUsd } = useCurrency();
  const trendLabel =
    liquidity.trend === 'expansion'
      ? 'Expansión de liquidez'
      : liquidity.trend === 'contraccion'
        ? 'Contracción de liquidez'
        : 'Liquidez estable';
  const trendTone =
    liquidity.trend === 'expansion' ? 'text-bull' : liquidity.trend === 'contraccion' ? 'text-bear' : 'text-muted';

  return (
    <CollapsibleCard
      title="Liquidez en stablecoins"
      icon={<Layers size={20} aria-hidden="true" />}
      info="Capital en stablecoins ancladas al dólar. Su expansión suele acompañar a fases de entrada de dinero al mercado, y su contracción a fases de salida."
      badge={<FreshnessBadge meta={meta} daily />}
    >

      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div>
          <div className="mt-0.5 font-mono text-[clamp(0.9rem,4vw,1.5rem)] font-bold text-primary">
            {formatCompactFromUsd(liquidity.totalUsd)}
          </div>
          <p className={cx('text-sm font-semibold', trendTone)}>{trendLabel}</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Delta label="7 días" value={liquidity.change7dPct} />
          <Delta label="30 días" value={liquidity.change30dPct} />
        </div>
      </div>

      <ul className="mt-3 space-y-1.5">
        {liquidity.top.map((asset) => (
          <li
            key={asset.symbol}
            className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5"
          >
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="text-sm font-semibold text-primary">{asset.symbol}</span>
              <span className="truncate text-[11px] text-muted">{asset.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="font-mono text-sm text-secondary">
                {formatCompactFromUsd(asset.circulatingUsd)}
              </span>
              {asset.change30dPct != null && (
                <span
                  className={cx('font-mono text-xs', asset.change30dPct >= 0 ? 'text-bull' : 'text-bear')}
                >
                  {formatPercent(asset.change30dPct)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </CollapsibleCard>
  );
}

function Delta({ label, value }: { label: string; value: number | null }) {
  if (value == null) return null;
  return (
    <span>
      <span className={cx('font-mono font-semibold', value >= 0 ? 'text-bull' : 'text-bear')}>
        {formatPercent(value)}
      </span>
      <span className="ml-1 text-xs text-muted">{label}</span>
    </span>
  );
}

/**
 * `parte`: solo uno de sus tres cuadros, para repartirlos en columnas en
 * escritorio (la misma consulta: no se repite la petición). Sin ella, los tres.
 */
export function OnchainSection({ parte }: { parte?: 'valoracion' | 'actividad' | 'liquidez' } = {}) {
  const query = useOnchainMetrics();
  const data = query.data?.data;
  const sources = query.data?.meta.sources ?? [];
  const activityMeta = sources.find((s) => s.provider.startsWith('coinmetrics:activity'));
  const cycleMeta = sources.find((s) => s.provider === 'coinmetrics');
  const liquidityMeta = sources.find((s) => s.provider === 'defillama');

  if (query.isLoading) return <Skeleton className={parte ? 'h-[260px]' : 'h-[480px]'} />;
  if ((query.isError || !data) && parte) {
    const [titulo, icono, fuente] =
      parte === 'liquidez'
        ? ['Liquidez en stablecoins', <Layers key="i" size={20} aria-hidden="true" />, 'DefiLlama']
        : parte === 'valoracion'
          ? ['Valoración del ciclo', <Gauge key="i" size={20} aria-hidden="true" />, 'Coin Metrics']
          : ['Actividad de la red', <Activity key="i" size={20} aria-hidden="true" />, 'Coin Metrics'];
    return (
      <CuadroNoDisponible title={titulo} icon={icono} fuente={fuente} nota={query.error?.message} onRetry={() => void query.refetch()}>
        {titulo} no está disponible ahora mismo. Vuelve sola en cuanto responda la fuente.
      </CuadroNoDisponible>
    );
  }
  if (query.isError || !data) {
    // Antes, un aviso genérico sin título; y en escritorio, nada.
    return (
      <CuadroNoDisponible
        title="Métricas on-chain"
        icon={<Gauge size={20} aria-hidden="true" />}
        fuente="Coin Metrics y DefiLlama"
        nota={query.error?.message}
        onRetry={() => void query.refetch()}
      >
        La valoración del ciclo, la actividad de la red y la liquidez en stablecoins no están
        disponibles ahora mismo. Vuelven solas en cuanto respondan las fuentes.
      </CuadroNoDisponible>
    );
  }

  // El hashrate ya está en «Red Bitcoin», en la misma pantalla y con un dato
  // más fresco (mempool.space, cada 30 min, frente al diario de Coin Metrics):
  // aquí sobraba. Quedan las tres métricas de USO de la red.
  const metrics = (data.activity?.metrics ?? []).filter((m) => m.id !== 'hashrate');

  // Si una de sus fuentes falla, su cuadro sigue ahí con el aviso: antes desaparecía.
  const valoracion = data.cycle ? (
    <CycleValuation cycle={data.cycle} meta={cycleMeta} />
  ) : (
    <CuadroNoDisponible title="Valoración del ciclo" icon={<Gauge size={20} aria-hidden="true" />} fuente="Coin Metrics" nota={cycleMeta?.note}>
      La valoración del ciclo (MVRV, beneficio latente, precio realizado) no está disponible ahora
      mismo. Vuelve sola en cuanto responda la fuente.
    </CuadroNoDisponible>
  );

  const actividad =
    metrics.length === 0 ? (
      <CuadroNoDisponible title="Actividad de la red" icon={<Activity size={20} aria-hidden="true" />} fuente="Coin Metrics" nota={activityMeta?.note}>
        La actividad de la red (transacciones, direcciones activas, comisiones) no está disponible
        ahora mismo. Vuelve sola en cuanto responda la fuente.
      </CuadroNoDisponible>
    ) : (
      <CollapsibleCard
        title="Actividad de la red"
        icon={<Activity size={20} aria-hidden="true" />}
        info="Métricas reales de la cadena de Bitcoin (Coin Metrics Community). Reflejan seguridad, uso y actividad. Se publican una vez al día."
        badge={<FreshnessBadge meta={activityMeta} daily />}
      >
        {/* Con un número impar de datos, el último ocupa la fila entera en vez
            de dejar una celda vacía a su lado (en escritorio van de tres en tres). */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2">
          {metrics.map((m) => (
            <MetricTile key={m.id} m={m} />
          ))}
        </div>
      </CollapsibleCard>
    );

  const liquidez = data.liquidity ? (
    <LiquidityCard liquidity={data.liquidity} meta={liquidityMeta} />
  ) : (
    <CuadroNoDisponible title="Liquidez en stablecoins" icon={<Layers size={20} aria-hidden="true" />} fuente="DefiLlama" nota={liquidityMeta?.note}>
      La liquidez en stablecoins no está disponible ahora mismo. Vuelve sola en cuanto responda
      la fuente.
    </CuadroNoDisponible>
  );

  if (parte === 'valoracion') return valoracion;
  if (parte === 'actividad') return actividad;
  if (parte === 'liquidez') return liquidez;

  return (
    <div className="space-y-4 sm:space-y-6">
      {valoracion}
      {actividad}
      {liquidez}
    </div>
  );
}
