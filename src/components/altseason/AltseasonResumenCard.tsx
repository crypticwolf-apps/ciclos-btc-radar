import { memo } from 'react';
import { ChevronDown } from 'lucide-react';
import type { LivePrices, PollState } from '@/hooks/useRealtime';
import { useLiveAltseason } from '@/hooks/useLiveAltseason';
import { useEnVista } from '@/hooks/useEnVista';
import { CollapsibleCard, useTarjetasFijas } from '@/components/ui/Collapsible';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { FreshnessTag } from '@/components/ui/FreshnessTag';
import { AltseasonGauge } from './AltseasonGauge';
import type { AltseasonResponse } from '@/types/altseason';
import { cx, formatDateTimeMadrid, formatNumberEs } from '@/lib/format';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';

// El marcador del Altseason Score, aparte del resto de la vista (que arrastra la
// librería de gráficos): en escritorio va arriba del todo, con lo esencial.

/**
 * El marcador por su cuenta, para la hoja de escritorio: se apunta a la misma
 * consulta que los demás cuadros y pide los precios en vivo solo mientras se ve.
 * `memo`: no depende del precio de Bitcoin en vivo.
 */
export const AltseasonResumen = memo(function AltseasonResumen() {
  const [ref, enVista] = useEnVista<HTMLDivElement>();
  const { query, data, prices } = useLiveAltseason(enVista);
  const meta = query.data?.meta.sources[0];

  return (
    <div ref={ref}>
      {query.isLoading ? (
        <Skeleton className="h-[420px]" />
      ) : query.isError ? (
        <NoDisponible nota={query.error?.message} onRetry={() => void query.refetch()} />
      ) : !data ? (
        <NoDisponible nota={meta?.note} />
      ) : (
        <SummaryCard data={data} status={meta?.status} live={prices} />
      )}
    </div>
  );
});

/** El Altseason sin datos (o con la petición fallida): el cuadro de siempre, con su aviso. */
export function NoDisponible({ nota, onRetry }: { nota?: string | null; onRetry?: () => void }) {
  return (
    <CuadroNoDisponible title="Altseason Score" titleClassName="text-primary" fuente="análisis de altcoins" nota={nota} onRetry={onRetry}>
      No se han podido obtener los datos de mercado necesarios. Vuelve solo en cuanto el proveedor
      responda; no se muestra una puntuación inventada mientras tanto.
    </CuadroNoDisponible>
  );
}


// --- Resumen ----------------------------------------------------------------

export function SummaryCard({
  data,
  status,
  live,
}: {
  data: AltseasonResponse;
  status?: string;
  live: PollState<LivePrices>;
}) {
  const { result, metrics } = data;
  const enVivo = live.data != null && !live.stale;
  const unavailable = result.score == null;

  return (
    <CollapsibleCard
      title="Altseason Score"
      titleClassName="text-primary"
      info="Mide si el capital está rotando de Bitcoin hacia las altcoins. Se calcula con siete métricas reales ponderadas; no es la Temperatura del mercado ni una recomendación."
      badge={
        enVivo ? (
          <FreshnessTag
            freshness="actualizado"
            at={live.data!.at}
            source="Amplitud, dominancia, ETH/BTC y ranking con precio en vivo cada 5 s · volumen y stablecoins cada 30 min"
          />
        ) : (
          <FreshnessTag
            freshness={status === 'stale' || status === 'cached' ? 'cache' : 'actualizado'}
            at={data.observedAt}
            source="CoinGecko · exchange · DefiLlama"
          />
        )
      }
    >

      {/* Puede crecer al alargar el cuadro en escritorio; el marcador, centrado. */}
      <div data-crece className="flex flex-col justify-center">
        <AltseasonGauge
          score={result.score}
          classification={result.classification}
          phaseLabel={result.phaseLabel}
        />
      </div>

      {unavailable && (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-sm leading-relaxed text-secondary">
          {result.unavailableReason} No se muestra un 0: faltan datos, que no es lo mismo que una
          rotación nula.
        </p>
      )}

      {/* Lo que significa cada tramo y cada fase está en Ajustes → Información;
          aquí, solo el estado y cuánto fiarse de él. */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Mini
          label="Confianza"
          value={result.confidence}
          tone={
            result.confidence === 'alta' ? 'bull' : result.confidence === 'media' ? 'btc' : 'bear'
          }
        />
        <Mini label="Cobertura" value={`${result.coverage}%`} hint={`${result.componentsAvailable}/${result.componentsTotal} métricas`} />
        <Mini label="Analizadas" value={String(metrics.analyzedCount)} hint={`${data.excludedCount} excluidas`} />
      </div>

      {/* De qué sale el número: antes, un cuadro aparte al final de la pantalla. */}
      <ComponentesScore data={data} />
    </CollapsibleCard>
  );
}

/**
 * Los componentes del score (peso efectivo y valor de cada métrica), dentro del
 * propio marcador. En el móvil, una sección cerrada que se abre al tocarla; en
 * escritorio, fija y abierta, como todo en la hoja.
 */
function ComponentesScore({ data }: { data: AltseasonResponse }) {
  const { result } = data;
  const fija = useTarjetasFijas();
  const Caja = fija ? 'div' : 'details';
  const Cabecera = fija ? 'div' : 'summary';

  return (
    <Caja className="group mt-4 border-t border-white/10 pt-3">
      <Cabecera
        className={cx(
          'flex list-none items-center gap-2 [&::-webkit-details-marker]:hidden',
          !fija && 'min-h-11 cursor-pointer',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-primary">Componentes del score</span>
          <span className="block text-[11px] text-muted">
            Peso efectivo y valor actual de las {result.components.length} métricas
          </span>
        </span>
        {!fija && (
          <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
        )}
      </Cabecera>
      <div className="mt-2 space-y-3">
        <ul className="space-y-1.5">
          {result.components.map((c) => (
            <li
              key={c.label}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2"
            >
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-primary">{c.label}</span>
              <span className="shrink-0 font-mono text-[11px] text-btc">{c.effectiveWeight}%</span>
              <span className="w-full font-mono text-[11px] text-secondary">
                {c.score == null ? 'sin dato' : `${c.rawValue} → ${c.score}`}
              </span>
            </li>
          ))}
        </ul>

        {result.penalties.length > 0 && (
          <p className="text-[11px] leading-relaxed text-bear">
            Penalizaciones aplicadas: {result.penalties.map((p) => `${p.reason} (−${p.points})`).join('; ')}
          </p>
        )}

        {result.missing.length > 0 && (
          <p className="text-[11px] leading-relaxed text-muted">
            Sin datos ahora mismo: {result.missing.join(', ')}. Su peso se ha repartido entre los componentes
            disponibles.
          </p>
        )}

        <p className="text-[11px] text-muted">
          Analizadas {data.metrics.analyzedCount} altcoins de {formatNumberEs(data.universeSize)} elegibles ·{' '}
          {data.excludedCount} excluidas · última actualización {formatDateTimeMadrid(data.observedAt)}.
        </p>
      </div>
    </Caja>
  );
}

function Mini({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'bull' | 'bear' | 'btc';
}) {
  const color =
    tone === 'bull' ? 'text-bull' : tone === 'bear' ? 'text-bear' : tone === 'btc' ? 'text-btc' : 'text-primary';
  return (
    <div className="liquid-subcard min-w-0 rounded-xl p-2.5">
      <p className="truncate text-[10px] leading-tight text-muted">{label}</p>
      {/* Sin `truncate`: «Rotación temprana» no cabe en una línea a 390 px y se
          quedaba en «Rotación Tempr…». Mejor dos líneas que media palabra. */}
      <p className={cx('text-sm font-bold capitalize leading-tight', color)}>{value}</p>
      {hint && <p className="truncate text-[10px] leading-tight text-muted">{hint}</p>}
    </div>
  );
}

