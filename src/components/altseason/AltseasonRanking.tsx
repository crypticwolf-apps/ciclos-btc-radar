import { useMemo, useState } from 'react';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { FreshnessTag } from '@/components/ui/FreshnessTag';
import type { LivePrices, PollState } from '@/hooks/useRealtime';
import { SegmentedControl } from '@/components/ui/Controls';
import { useCurrency } from '@/contexts/CurrencyContext';
import type { AltcoinRow } from '@/types/altseason';
import { cx, formatPercent } from '@/lib/format';
import { priceFractionDigits } from '@/lib/currency';

// =============================================================================
// Ranking de altcoins.
//
// Una tabla compacta: en el móvil, con las columnas que caben sin desplazamiento
// lateral (moneda, precio, 7 y 30 días y «vs BTC»; la fuerza, un punto de
// color); en escritorio, todas. Se muestran pocas de entrada y hay un botón
// «Ver las N»: así la vista no se hace interminable ni necesita contenedores
// con scroll propio.
//
// EN VIVO: las filas llegan ya rehechas con el último precio (cada 5 s, ver
// hooks/useLiveAltseason): precio, capitalización, 7/30/90 días, «vs BTC» y
// fortaleza. Es el mismo cálculo que mueve el marcador de arriba, así que el
// ranking y el score nunca cuentan cosas distintas.
// =============================================================================

type SortKey = 'marketCap' | 'change7d' | 'change30d' | 'change90d' | 'vsBtc';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'marketCap', label: 'Cap.' },
  { value: 'change7d', label: '7 d' },
  { value: 'change30d', label: '30 d' },
  { value: 'change90d', label: '90 d' },
  { value: 'vsBtc', label: 'vs BTC' },
];

const INITIAL = 10;

const EXCHANGE: Record<string, string> = { binance: 'Binance', okx: 'OKX', bybit: 'Bybit' };

const FUERZAS = [
  { label: 'Fuerte', tone: 'text-bull' },
  { label: 'Mejorando', tone: 'text-btc' },
  { label: 'Neutral', tone: 'text-muted' },
  { label: 'Débil', tone: 'text-bear' },
] as const;

/** Etiqueta de fortaleza a partir de las medias móviles y el resultado vs BTC. */
function strength(row: AltcoinRow): (typeof FUERZAS)[number] {
  const above = [row.aboveSma20, row.aboveSma50, row.aboveSma200].filter(Boolean).length;
  if (row.beatsBtc && above >= 2) return FUERZAS[0];
  if (row.beatsBtc) return FUERZAS[1];
  if (above === 0) return FUERZAS[3];
  return FUERZAS[2];
}

export function AltseasonRanking({
  rows,
  live,
  defaultOpen = true,
}: {
  /** Filas ya recalculadas con el precio en vivo, si lo hay. */
  rows: AltcoinRow[];
  /** Estado del sondeo de precios, para la etiqueta de frescura. */
  live?: PollState<LivePrices>;
  defaultOpen?: boolean;
}) {
  const enVivo = live?.data != null && !live.stale;

  const { formatFromUsd, formatCompactFromUsd } = useCurrency();
  // Precio con sus cifras significativas: «2,4712 €», no «2 €».
  const precio = (usd: number) => {
    const d = priceFractionDigits(usd);
    return formatFromUsd(usd, { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const [sort, setSort] = useState<SortKey>('marketCap');
  const [showAll, setShowAll] = useState(false);

  const sorted = useMemo(() => {
    const val = (r: AltcoinRow): number => {
      switch (sort) {
        case 'change7d':
          return r.change7d ?? -Infinity;
        case 'change30d':
          return r.change30d ?? -Infinity;
        case 'change90d':
          return r.change90d ?? -Infinity;
        case 'vsBtc':
          return r.vsBtc90d ?? -Infinity;
        default:
          return r.marketCapUsd;
      }
    };
    return [...rows].sort((a, b) => val(b) - val(a));
  }, [rows, sort]);

  const visible = showAll ? sorted : sorted.slice(0, INITIAL);

  return (
    <CollapsibleCard
      title="Ranking de altcoins"
      titleClassName="text-primary"
      defaultOpen={defaultOpen}
      badge={
        live?.data ? (
          <FreshnessTag
            freshness={enVivo ? 'actualizado' : 'cache'}
            at={live.data.at}
            source={`${EXCHANGE[live.data.source] ?? live.data.source} · precio al contado cada 5 s`}
          />
        ) : (
          <span className="text-xs text-muted">{rows.length} analizadas</span>
        )
      }
    >
      {live?.data && (
        <p className="mb-2 text-[11px] text-muted">
          {enVivo ? 'Precios en vivo' : 'Último precio válido'} de {EXCHANGE[live.data.source] ?? live.data.source} · {rows.length}{' '}
          analizadas. Precio, capitalización, variaciones y fortaleza se recalculan con cada precio.
        </p>
      )}

      <div className="mb-3">
        <p className="mb-1.5 text-[11px] text-muted">Ordenar por</p>
        <SegmentedControl<SortKey>
          size="sm"
          value={sort}
          onChange={setSort}
          options={SORTS}
          className="w-full [&>button]:flex-1"
        />
      </div>

      {/* Una tabla compacta, también en el móvil (sin desplazamiento lateral):
          allí, la moneda con su fuerza (el punto de color), el precio, 7 y 30
          días (90 al ordenar por 90) y «vs BTC»; en escritorio, además, la
          capitalización, los 90 días y la fuerza con su nombre. */}
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">
          Ranking de altcoins por capitalización y rendimiento frente a Bitcoin
        </caption>
        <thead>
          <tr className="border-b border-white/10 text-left text-[11px] text-muted lg:text-xs">
            <th scope="col" className="hidden w-[5%] py-2 lg:table-cell">#</th>
            <th scope="col" className="w-[31%] py-2 lg:w-[19%]">Moneda</th>
            <th scope="col" className="w-[22%] py-2 text-right lg:w-[13%]">Precio</th>
            <th scope="col" className="hidden w-[12%] py-2 text-right lg:table-cell">Cap.</th>
            <th scope="col" className="w-[15%] py-2 text-right lg:w-[10%]">7 d</th>
            <th scope="col" className={cx('w-[15%] py-2 text-right lg:w-[10%]', sort === 'change90d' && 'hidden lg:table-cell')}>
              30 d
            </th>
            <th scope="col" className={cx('w-[15%] py-2 text-right lg:w-[10%]', sort !== 'change90d' && 'hidden lg:table-cell')}>
              90 d
            </th>
            <th scope="col" className="w-[17%] py-2 text-right lg:w-[10%]">vs BTC</th>
            <th scope="col" className="hidden w-[11%] py-2 text-right lg:table-cell">Fuerza</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => {
            const s = strength(r);
            return (
              <tr key={r.symbol} className="border-b border-white/5 last:border-b-0">
                <td className="hidden py-1.5 font-mono text-xs text-muted lg:table-cell">{i + 1}</td>
                <th scope="row" className="py-2 pr-1 text-left font-medium text-primary lg:py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {/* La fuerza, en el móvil: un punto de su color (el nombre, en la leyenda de debajo). */}
                    <span className={cx('h-2 w-2 shrink-0 rounded-full bg-current lg:hidden', s.tone)} title={s.label} aria-hidden="true" />
                    <span className="sr-only lg:hidden">{`${i + 1}. `}</span>
                    <span className="truncate text-[13px] font-bold lg:text-sm lg:font-medium">{r.symbol}</span>
                    <span className="sr-only lg:hidden">{`, ${s.label}`}</span>
                  </span>
                  <span className="block truncate text-[10px] font-normal text-muted">{r.name}</span>
                </th>
                <td className="py-2 text-right font-mono text-[11px] text-secondary lg:py-1.5 lg:text-sm">
                  {precio(r.priceUsd)}
                </td>
                <td className="hidden py-1.5 text-right font-mono text-xs text-muted lg:table-cell">
                  {formatCompactFromUsd(r.marketCapUsd)}
                </td>
                <Td value={r.change7d} />
                <Td value={r.change30d} className={sort === 'change90d' ? 'hidden lg:table-cell' : undefined} />
                <Td value={r.change90d} className={sort !== 'change90d' ? 'hidden lg:table-cell' : undefined} />
                <Td value={r.vsBtc90d} bold />
                <td className={cx('hidden py-1.5 text-right text-xs font-semibold lg:table-cell', s.tone)}>{s.label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Qué es cada punto de color (solo en el móvil: en escritorio va su nombre). */}
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted lg:hidden" aria-hidden="true">
        {FUERZAS.map((f) => (
          <span key={f.label} className="inline-flex items-center gap-1">
            <span className={cx('h-2 w-2 rounded-full bg-current', f.tone)} />
            {f.label}
          </span>
        ))}
      </p>

      {sorted.length > INITIAL && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="liquid-action mt-3 flex min-h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-secondary"
        >
          {showAll ? 'Ver menos' : `Ver las ${sorted.length} altcoins`}
        </button>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        No se incluyen stablecoins ni versiones envueltas o en staking de otro activo. «vs BTC» es
        la diferencia de rendimiento a 90 días frente a Bitcoin, en puntos porcentuales.
      </p>
    </CollapsibleCard>
  );
}

function Td({ value, bold, className }: { value: number | null; bold?: boolean; className?: string }) {
  return (
    <td
      className={cx(
        'py-2 text-right font-mono text-[11px] lg:py-1.5 lg:text-xs',
        value == null ? 'text-muted' : value >= 0 ? 'text-bull' : 'text-bear',
        bold && 'font-bold',
        className,
      )}
    >
      {value == null ? '—' : formatPercent(value)}
    </td>
  );
}
