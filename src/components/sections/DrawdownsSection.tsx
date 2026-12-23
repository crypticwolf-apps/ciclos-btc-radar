import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis, YAxis, type LabelProps } from 'recharts';
import type { MarketData } from '@/types';
import { cx, formatGainPct, formatPercent } from '@/lib/format';
import { useCurrency } from '@/contexts/CurrencyContext';
import { ChartCard } from '@/components/ui/Card';
import { MetricCard } from '@/components/ui/MetricCard';
import { TrendingDown, Clock, ArrowUp } from 'lucide-react';
import { fechaEs } from '@/lib/intl';

interface SectionProps {
  data: MarketData;
}

export function DrawdownsSection({ data }: SectionProps) {
  const { bitcoin } = data;
  const { formatFromUsd } = useCurrency();

  // Resumen del histórico, contado sobre la propia serie. Antes eran cuatro
  // cifras escritas a mano («4 caídas», «100% han recuperado», «+101%») que no
  // se movían aunque cambiara el histórico ni cuando la caída actual empeoraba.
  const cerradas = data.drawdowns.filter((d) => !d.current);
  const profundas = cerradas.filter((d) => d.drawdown <= -50);
  const recuperadas = cerradas.filter((d) => d.recovery != null);
  const rallyMinimo = recuperadas.length
    ? Math.min(...recuperadas.map((d) => d.recovery!))
    : null;

  return (
    <ChartCard
      title="Caídas y recuperaciones"
      subtitle="Cuánto ha caído Bitcoin en cada ciclo y qué vino después"
      info="Abajo, en rojo, la caída desde el máximo de cada ciclo. Arriba, en verde, el rally posterior hasta el siguiente pico, en escala logarítmica: del +692 % al +53.814 % hay un salto tan grande que en escala normal los rallies recientes parecerían cero. «Actual» es una caída todavía abierta: no tiene rally que contar."
    >
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <MetricCard
          label="Caída desde el ATH"
          value={formatPercent(bitcoin.drawdownDesdeAth)}
          sub={bitcoin.ath == null ? 'Máximo histórico no disponible' : `ATH ${formatFromUsd(bitcoin.ath)}`}
          tone="bear"
          icon={TrendingDown}
          info="Distancia porcentual entre el precio actual y el máximo histórico."
        />
        <MetricCard
          label="Tiempo desde el ATH"
          value={bitcoin.diasDesdeAth == null ? '—' : `${bitcoin.diasDesdeAth} días`}
          sub={
            bitcoin.athFecha == null
              ? 'Fecha del máximo no disponible'
              : `Máximo el ${fechaEs().format(new Date(bitcoin.athFecha))}`
          }
          tone="neutral"
          icon={Clock}
        />
        <MetricCard
          label="Para volver al ATH"
          value={formatPercent(bitcoin.recuperacionNecesaria)}
          sub="Subida necesaria desde aquí"
          tone="neutral"
          icon={ArrowUp}
          info="Cuando caes un 50%, necesitas un +100% para recuperarte. Por eso las caídas profundas exigen rallies grandes."
        />
        <MetricCard
          label="Caídas de más del 50%"
          // Sin histórico, «—»: un 0 diría que no ha habido ninguna.
          value={cerradas.length === 0 ? '—' : String(profundas.length)}
          sub={cerradas.length === 0 ? 'Histórico no disponible' : `de ${cerradas.length} ciclos cerrados`}
          tone="neutral"
          info="Caídas ya cerradas: las que llegaron a suelo y encadenaron un nuevo máximo. La caída en curso no cuenta aquí."
        />
      </div>

      {data.drawdowns.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          El histórico de caídas no está disponible: la serie diaria de precios no ha llegado.
        </p>
      ) : (
        <CaidasYRallies filas={data.drawdowns} />
      )}

      {cerradas.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3">
          <MetricCard
            label="Caídas ya recuperadas"
            value={`${recuperadas.length}/${cerradas.length}`}
            tone={recuperadas.length === cerradas.length ? 'bull' : 'neutral'}
          />
          <MetricCard
            label="Rally más flojo"
            value={rallyMinimo == null ? '—' : formatGainPct(rallyMinimo)}
            sub="El menor de los rebotes medidos"
            tone="bull"
          />
        </div>
      )}
    </ChartCard>
  );
}

const MARGEN = { top: 0, right: 6, left: 6, bottom: 0 };
// Con separador de miles siempre (+2.021 %, como el resto de la app).
const pct = (v: number) => formatGainPct(v);

/**
 * La cifra de cada caída, bajo el extremo visible de su barra. Con la posición
 * de serie («bottom») Recharts la dejaba fuera del gráfico en este eje al revés.
 */
function EtiquetaCaida(props: LabelProps) {
  const { x, y, width, height, value } = props;
  if (typeof value !== 'number') return null;
  const [cx0, y0, w, h] = [Number(x), Number(y), Number(width), Number(height)];
  if (![cx0, y0, w, h].every(Number.isFinite)) return null;
  const abajo = Math.max(y0, y0 + h);
  return (
    <text x={cx0 + w / 2} y={abajo + 12} textAnchor="middle" fill="var(--text-secondary)" fontSize={10} fontWeight={700}>
      {pct(value)}
    </text>
  );
}

/**
 * Cada ciclo en su columna: la caída hacia abajo, desde 0 %, y el rally
 * posterior hacia arriba. El rally va en escala logarítmica (el logaritmo de
 * cuántas veces se multiplicó el precio) y cada barra lleva su cifra real: en
 * escala normal el +53.814 % de 2011 dejaba los rallies recientes en cero, y
 * el eje de las caídas, sin anclar a 0, empezaba en −64 % y escondía la actual.
 */
function CaidasYRallies({ filas }: { filas: MarketData['drawdowns'] }) {
  const datos = filas.map((d) => ({
    ...d,
    // En positivo y con el eje al revés: la barra cuelga de 0 % hacia abajo y
    // su cifra va debajo (con valores negativos Recharts no la dibujaba).
    caida: Math.abs(d.drawdown),
    // ×539 → 2,73; sin rally (o un rally negativo, que no existe), nada.
    alto: d.recovery != null && d.recovery > 0 ? Math.log10(1 + d.recovery / 100) : null,
  }));
  const maxAlto = Math.max(...datos.map((d) => d.alto ?? 0), 1);

  return (
    <div data-crece className="mt-4 flex h-72 flex-col sm:h-80">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-bull">
        <span className="h-2 w-2 rounded-sm bg-bull" aria-hidden="true" />
        Rally hasta el siguiente máximo
        <span className="font-normal text-muted">· escala logarítmica</span>
      </p>
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ ...MARGEN, top: 18 }} barCategoryGap="22%">
            <XAxis dataKey="period" hide />
            <YAxis hide domain={[0, maxAlto]} />
            <Bar dataKey="alto" name="Rally posterior" fill="#22c55e" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList
                dataKey="recovery"
                position="top"
                formatter={(v: unknown) => (typeof v === 'number' && v > 0 ? pct(v) : '')}
                fill="var(--text-secondary)"
                fontSize={10}
                fontWeight={700}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Los ciclos, entre las dos mitades: la misma rejilla que las barras. */}
      <div
        className="grid border-y border-white/10 py-1"
        style={{ gridTemplateColumns: `repeat(${datos.length}, minmax(0, 1fr))`, paddingInline: MARGEN.left }}
      >
        {datos.map((d) => (
          <span
            key={d.period}
            className={cx(
              'truncate text-center text-[10px] font-semibold sm:text-[11px]',
              d.current ? 'text-btc' : 'text-secondary',
            )}
          >
            {d.period}
          </span>
        ))}
      </div>

      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ ...MARGEN, bottom: 18 }} barCategoryGap="22%">
            <XAxis dataKey="period" hide />
            <YAxis hide reversed domain={[0, 100]} />
            <Bar dataKey="caida" name="Caída desde el máximo" radius={[0, 0, 4, 4]} isAnimationActive={false}>
              {datos.map((d) => (
                // La caída abierta, más clara: aún puede ir a más.
                <Cell key={d.period} fill="#ef4444" fillOpacity={d.current ? 0.6 : 1} />
              ))}
              <LabelList dataKey="drawdown" content={EtiquetaCaida} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700 dark:text-bear">
        <span className="h-2 w-2 rounded-sm bg-bear" aria-hidden="true" />
        Caída desde el máximo
        <span className="font-normal text-muted">· desde 0 %</span>
      </p>
    </div>
  );
}
