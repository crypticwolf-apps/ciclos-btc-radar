import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MarketData } from '@/types';
import { ChartCard } from '@/components/ui/Card';
import { SubTitulo } from '@/components/ui/Collapsible';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { MiedoCodiciaCard } from './MiedoCodiciaCard';
import { useState } from 'react';
import { cx, formatGainPct, formatNumberEs } from '@/lib/format';

interface SectionProps {
  data: MarketData;
  /** Solo una de sus dos tarjetas, para repartirlas en columnas en escritorio. */
  parte?: 'rsi' | 'miedo';
}

export function RsiFearSection({ data, parte }: SectionProps) {
  return (
    <div className="space-y-3 sm:space-y-4">
      {parte !== 'miedo' && (
      <ChartCard
        title="RSI en sobreventa histórica"
        subtitle="Pocas veces en la historia el RSI ha caído por debajo de 30"
        info="El RSI (Índice de Fuerza Relativa) mide el momentum. Por debajo de 30 indica sobreventa; por encima de 70, sobrecompra. Una lectura extrema no marca el suelo: solo dice que la caída ha sido rápida."
      >
        {data.rsiBottoms.length === 0 ? (
          <p className="text-sm text-muted">
            No hay suelos de RSI que mostrar: la serie diaria de precios no ha llegado.
          </p>
        ) : (
          <>
        <div data-crece className="h-56 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.rsiBottoms} margin={{ top: 16, right: 16, left: 4, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
              <XAxis dataKey="event" stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
              <YAxis stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} domain={[0, 40]} width={32} />
              <Tooltip content={<ChartTooltip titleKey="event" formatter={(v) => formatNumberEs(v, 1)} />} />
              <ReferenceLine y={30} stroke="#ef4444" strokeDasharray="5 5" label={{ value: 'Sobreventa', fill: '#ef4444', fontSize: 11, position: 'insideTopLeft' }} />
              <Bar dataKey="rsi" name="RSI (14d)" radius={[4, 4, 0, 0]}>
                {data.rsiBottoms.map((e, i) => (
                  <Cell key={i} fill={e.current ? '#f59e0b' : '#3b82f6'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <RetornosTrasSenal senales={data.rsiBottoms} />
          </>
        )}
      </ChartCard>
      )}

      {/* Miedo y codicia, con sus zonas */}
      {parte !== 'rsi' && (
      <>
      <MiedoCodiciaCard data={data} />
      </>
      )}
    </div>
  );
}

/** Cuántas señales se ven sin desplegar: las más recientes. */
const RECIENTES = 6;

/**
 * Qué pasó un año después de cada señal: un resumen (cuántas acabaron en
 * positivo, la mediana y la peor) y una tabla compacta, de la más reciente a la
 * más antigua, con las últimas a la vista y el resto a un toque. Antes eran 18
 * fichas grandes, nueve filas en el móvil.
 */
function RetornosTrasSenal({ senales }: { senales: MarketData['rsiBottoms'] }) {
  const [todas, setTodas] = useState(false);
  const cerradas = senales.map((s) => s.return1Y).filter((v): v is number => v != null);
  const positivas = cerradas.filter((v) => v >= 0).length;
  const ordenadas = [...cerradas].sort((a, b) => a - b);
  const mitad = Math.floor(ordenadas.length / 2);
  const mediana =
    ordenadas.length === 0
      ? null
      : ordenadas.length % 2
        ? ordenadas[mitad]!
        : (ordenadas[mitad - 1]! + ordenadas[mitad]!) / 2;
  const peor = ordenadas[0] ?? null;
  const recientes = [...senales].reverse();
  const visibles = todas ? recientes : recientes.slice(0, RECIENTES);
  const tono = (v: number | null) => (v == null ? 'text-muted' : v < 0 ? 'text-bear' : 'text-bull');

  return (
    <div className="mt-4">
      <SubTitulo className="mb-2 text-xs font-semibold text-secondary sm:text-sm">
        Retorno 12 meses después de cada señal (histórico, no predicción)
      </SubTitulo>
      {cerradas.length > 0 && (
        <dl className="mb-2 grid grid-cols-3 gap-2">
          {[
            { k: 'En positivo', v: `${positivas} de ${cerradas.length}`, c: 'text-primary' },
            { k: 'Mediana', v: mediana == null ? '—' : formatGainPct(Math.round(mediana)), c: tono(mediana) },
            { k: 'La peor', v: peor == null ? '—' : formatGainPct(peor), c: tono(peor) },
          ].map((d) => (
            <div key={d.k} className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
              <dt className="truncate text-[10px] font-semibold text-muted">{d.k}</dt>
              <dd className={cx('mt-0.5 truncate font-mono text-sm font-bold sm:text-base', d.c)}>{d.v}</dd>
            </div>
          ))}
        </dl>
      )}
      <table className="w-full text-xs">
        <caption className="sr-only">Señales de sobreventa del RSI y rendimiento a 12 meses</caption>
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-muted">
            <th scope="col" className="py-1 text-left font-semibold">Señal</th>
            <th scope="col" className="py-1 text-right font-semibold">RSI</th>
            <th scope="col" className="py-1 text-right font-semibold">A 12 meses</th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((b) => (
            <tr key={b.event} className={cx('border-t border-white/10', b.current && 'bg-btc/5')}>
              <th scope="row" className={cx('py-1.5 pl-1 text-left font-semibold capitalize', b.current ? 'text-btc' : 'text-secondary')}>
                {b.event}
              </th>
              <td className="py-1.5 text-right font-mono text-secondary">{formatNumberEs(b.rsi, 1)}</td>
              <td className={cx('py-1.5 pr-1 text-right font-mono font-bold', tono(b.return1Y))}>
                {b.return1Y == null ? (
                  <span className="font-sans text-[11px] font-normal">aún sin cerrar el año</span>
                ) : (
                  formatGainPct(b.return1Y)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {senales.length > RECIENTES && (
        <button
          type="button"
          onClick={() => setTodas((v) => !v)}
          aria-expanded={todas}
          className="liquid-action mt-2 flex min-h-11 w-full items-center justify-center rounded-xl px-3 text-xs font-bold text-secondary"
        >
          {todas ? `Ver solo las ${RECIENTES} últimas` : `Ver las ${senales.length} señales`}
        </button>
      )}
    </div>
  );
}
