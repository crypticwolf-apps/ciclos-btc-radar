import { useMemo, useState, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MarketData } from '@/types';
import { cx, formatDateEs, formatGainPct } from '@/lib/format';
import { useCurrency } from '@/contexts/CurrencyContext';
import { ChartCard } from '@/components/ui/Card';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { SegmentedControl } from '@/components/ui/Controls';
import { HalvingCountdown } from '@/components/ui/HalvingCountdown';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { FaseActualCard } from './FaseActualCard';
import { Columnas, type ItemColumna } from '@/components/layout/Columnas';
import { fechaEs } from '@/lib/intl';
import { SERIE_AZUL, SERIE_VIOLETA } from '@/lib/coloresSerie';

/**
 * Ciclos → Ciclo BTC en el móvil. `precio`: la tarjeta del precio, que va la
 * primera (la pone CyclesView). En escritorio estos cuadros van sueltos en la
 * hoja única (views/HojaEscritorio).
 */
export function CyclesSection({
  data,
  precio,
  comparativa = [],
}: {
  data: MarketData;
  precio?: ReactNode;
  /** La comparativa de ciclos, al final: dónde está cada ciclo y en el mismo punto. */
  comparativa?: ItemColumna[];
}) {
  return (
    <Columnas
      items={[
        ...(precio ? [{ clave: 'precio', nodo: precio }] : []),
        // El gráfico de los ciclos y la cuenta atrás del halving van juntos.
        {
          clave: 'ciclos',
          nodo: (
            <div className="grid gap-3">
              <GraficoCiclosCard data={data} />
              <HalvingCountdown info={data.halvingInfo} />
            </div>
          ),
        },
        { clave: 'halvings', nodo: <HistoricoHalvingsCard data={data} /> },
        { clave: 'fase', nodo: <FaseActualCard fase={data.fase} /> },
        ...comparativa,
      ]}
    />
  );
}

/** El gráfico de los ciclos de Bitcoin, en escala logarítmica o lineal. */
export function GraficoCiclosCard({ data }: { data: MarketData }) {
  const [scale, setScale] = useState<'log' | 'lineal'>('log');
  const log = scale === 'log';
  const { currency, usdToEur, formatDirect } = useCurrency();

  // Los precios, ya en la moneda que se ve: así las marcas del eje salen
  // redondas en esa moneda. Antes eran cifras redondas en dólares pasadas a
  // euros y el eje decía «86 mil €, 9 mil €, 860 €…».
  const factor = currency === 'eur' ? usdToEur : 1;
  const puntos = useMemo(
    () => data.cyclePrices.map((p) => ({ ...p, price: p.price * factor })),
    [data.cyclePrices, factor],
  );
  // En logarítmica, una marca por potencia de diez (1 €, 10 €, 100 €…) desde la
  // de debajo del mínimo: sin el «0 €» de antes, que en esta escala no existe.
  const decadas = useMemo(() => {
    const precios = puntos.map((p) => p.price).filter((v) => v > 0);
    if (precios.length === 0) return undefined;
    const desde = Math.floor(Math.log10(Math.min(...precios)));
    const hasta = Math.floor(Math.log10(Math.max(...precios) * 1.6));
    return Array.from({ length: hasta - desde + 1 }, (_, k) => 10 ** (desde + k));
  }, [puntos]);
  const marca = (value: number) =>
    formatDirect(value, { compact: true, maximumFractionDigits: value > 0 && value < 1 ? 2 : 0 });
  // En el eje, solo el año de cada punto («2011 Pico» → «2011») y una sola vez
  // si un año tiene pico y suelo; el detalle sale al pasar por el punto. Antes
  // el eje llevaba la etiqueta entera y, por no caber, solo enseñaba cuatro.
  // En un gráfico estrecho (el móvil), el año corto («’17») y «Hoy»: con el
  // año entero, diez etiquetas no caben en 300 px y se pisaban.
  const [estrecho, setEstrecho] = useState(false);
  const etiquetaEje = useMemo(() => {
    const anio = (y: string) => /\d{4}/.exec(y)?.[0] ?? y;
    const segundos = new Set(
      puntos.filter((p, i) => i > 0 && anio(p.year) === anio(puntos[i - 1]!.year)).map((p) => p.year),
    );
    return (y: string) => {
      if (segundos.has(y)) return '';
      const a = anio(y);
      if (!estrecho) return a;
      return /^\d{4}$/.test(a) ? `’${a.slice(2)}` : a === 'Actual' ? 'Hoy' : a;
    };
  }, [puntos, estrecho]);

  return (
    <ChartCard
      title="Los ciclos de Bitcoin"
      subtitle="Histórico de suelos, expansiones y picos"
      info="La escala logarítmica permite comparar ciclos con precios muy diferentes."
      action={
        <SegmentedControl<'log' | 'lineal'>
          size="sm"
          value={scale}
          onChange={setScale}
          options={[{ value: 'log', label: 'Log' }, { value: 'lineal', label: 'Lineal' }]}
        />
      }
    >
      <div data-crece className="h-64 min-w-0 sm:h-80">
        <ResponsiveContainer width="100%" height="100%" onResize={(ancho) => setEstrecho(ancho < 480)}>
          <AreaChart data={puntos} margin={{ top: 12, right: 8, left: 0, bottom: 2 }}>
            <defs>
              <linearGradient id="cycleGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.55} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" />
            {/* `padding`: el punto de hoy (el último) salía cortado contra el borde. */}
            <XAxis dataKey="year" stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} interval={0} padding={{ left: 8, right: 14 }} tickFormatter={etiquetaEje} />
            <YAxis stroke="var(--text-muted)" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} scale={log ? 'log' : 'linear'} domain={log ? [decadas?.[0] ?? 0.1, (max: number) => max * 1.6] : [0, (max: number) => Math.ceil(max * 1.1)]} ticks={log ? decadas : undefined} tickFormatter={(value) => marca(Number(value))} width={60} />
            <Tooltip content={<ChartTooltip titleKey="year" renderBody={(point) => (
              <div>
                <p className="font-mono text-base font-bold text-primary">{formatDirect(Number(point.price))}</p>
                <p className="text-xs text-muted">Ciclo {String(point.cycle)} · {String(point.phase)}</p>
              </div>
            )} />} />
            <Area type="monotone" dataKey="price" stroke="#f59e0b" strokeWidth={2.5} fill="url(#cycleGrad)" dot={(props) => {
              const { cx, cy, payload, index } = props;
              if (payload.isPeak) return <circle key={index} cx={cx} cy={cy} r={5} fill={SERIE_AZUL} stroke="#fff" strokeWidth={1.5} />;
              if (payload.isBottom) return <circle key={index} cx={cx} cy={cy} r={5} fill={SERIE_VIOLETA} stroke="#fff" strokeWidth={1.5} />;
              if (payload.isCurrent) return <circle key={index} cx={cx} cy={cy} r={6} fill="#f59e0b" stroke="#fff" strokeWidth={2} />;
              return <circle key={index} cx={cx} cy={cy} r={2.5} fill="#f59e0b" />;
            }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <Legend />
    </ChartCard>
  );
}

// «Comparación de rendimiento por ciclo» ya no está: repetía el suelo → techo de
// cada ciclo que esta misma tabla da con más detalle, y lo hacía con otro método
// (zigzag sobre la serie), así que el mismo ciclo podía salir con dos cifras
// distintas en la misma pantalla.
export function HistoricoHalvingsCard({ data }: { data: MarketData }) {
  const { formatFromUsd } = useCurrency();
  return (
    <CollapsibleCard
      titleClassName="text-primary"
      title="Histórico de halvings"
      subtitle="Suelo, halving, techo y revalorización de cada ciclo, incluido el actual"
    >
      <div className="grid gap-2 lg:hidden">
        {data.halvings.map((halving) => (
          <HalvingMobileCard key={halving.year} halving={halving} fila={fila(halving, data.bitcoin.precio, formatFromUsd)} />
        ))}
      </div>
      <table className="mt-3 hidden w-full table-fixed text-sm lg:table">
        <caption className="sr-only">
          Suelo, precio en el halving, techo y revalorización de cada ciclo de Bitcoin, incluido el ciclo en curso
        </caption>
        <thead><tr className="border-b border-white/10 text-left text-xs text-muted">
          <th scope="col" className="w-[16%] py-2">Ciclo</th>
          <th scope="col" className="w-[21%] py-2 text-right">Suelo del ciclo</th>
          <th scope="col" className="w-[21%] py-2 text-right">En el halving</th>
          <th scope="col" className="w-[21%] py-2 text-right">Techo del ciclo</th>
          <th scope="col" className="w-[21%] py-2 text-right">Suelo → techo</th>
        </tr></thead>
        <tbody>{data.halvings.map((halving) => {
          const f = fila(halving, data.bitcoin.precio, formatFromUsd);
          return (
            <tr
              key={halving.year}
              className={cx('border-b border-white/5 align-top', halving.actual && 'bg-btc/5')}
            >
              <th scope="row" className="py-3 pl-2 text-left font-medium text-primary">
                {halving.year}
                {halving.actual && <EnCurso />}
                <span className="block text-[10px] font-normal text-muted">{halving.reward}</span>
              </th>
              <CeldaTabla c={f.suelo} tono="text-secondary" />
              <CeldaTabla c={f.halving} tono="text-secondary" />
              <CeldaTabla c={f.techo} tono="text-secondary" />
              <CeldaTabla c={f.revalorizacion} tono="text-bull" bold />
            </tr>
          );
        })}</tbody>
      </table>
    </CollapsibleCard>
  );
}

// --- Histórico de halvings ---------------------------------------------------

interface CeldaDato {
  valor: string;
  /** Línea pequeña bajo el valor: fecha o aclaración. */
  nota: string | null;
  /** Valor que todavía no existe: se pinta apagado. */
  pendiente?: boolean;
}

type Halving = MarketData['halvings'][number];

/** Mes y año, para una fecha que es una estimación («≈ abr 2028»). */
function mesAprox(iso: string): string {
  return fechaEs({ month: 'short', year: 'numeric' }).format(new Date(iso));
}

/**
 * Las cuatro celdas de un ciclo. El ciclo en curso enseña solo lo que ya se
 * sabe: su suelo hasta hoy (provisional, aún puede bajar) y la fecha estimada
 * del próximo halving. Lo que no ha ocurrido —precio del halving, techo y su
 * fecha— queda «por determinar», nunca relleno con una proyección.
 */
function fila(h: Halving, precioHoy: number, formatFromUsd: (v: number) => string) {
  // El suelo del ciclo en curso sale de los cierres hasta ayer: si el precio de
  // hoy lo perfora, el suelo provisional es hoy (y no «−1 % sobre el suelo»).
  const sueloHoy = h.halvingEstimado && h.sueloCiclo != null && precioHoy > 0 && precioHoy < h.sueloCiclo;
  const sueloCiclo = sueloHoy ? precioHoy : h.sueloCiclo;
  const suelo: CeldaDato = {
    valor: sueloCiclo == null ? '—' : formatFromUsd(sueloCiclo),
    nota: sueloHoy
      ? 'hoy · provisional'
      : h.sueloFecha
        ? `${formatDateEs(h.sueloFecha)}${h.halvingEstimado ? ' · provisional' : ''}`
        : null,
  };

  if (!h.halvingEstimado) {
    return {
      suelo,
      halving: {
        valor: h.priceAtHalving == null ? '—' : formatFromUsd(h.priceAtHalving),
        nota: formatDateEs(h.fecha),
      } satisfies CeldaDato,
      techo: {
        valor: h.picoCiclo == null ? 'En curso' : formatFromUsd(h.picoCiclo),
        nota: h.picoFecha ? `${formatDateEs(h.picoFecha)}${h.cicloAbierto ? ' · puede subir' : ''}` : null,
      } satisfies CeldaDato,
      revalorizacion: {
        valor: h.sueloAPicoPct == null ? '—' : formatGainPct(h.sueloAPicoPct),
        nota: h.cicloAbierto ? 'ciclo abierto' : null,
      } satisfies CeldaDato,
    };
  }

  const desdeSuelo =
    sueloCiclo != null && sueloCiclo > 0
      ? Math.round(((precioHoy - sueloCiclo) / sueloCiclo) * 100)
      : null;
  return {
    suelo,
    halving: { valor: 'Por determinar', nota: `≈ ${mesAprox(h.fecha)} · estimado`, pendiente: true } satisfies CeldaDato,
    techo: { valor: 'Por determinar', nota: 'fecha por determinar', pendiente: true } satisfies CeldaDato,
    revalorizacion: {
      valor: 'Por determinar',
      nota: desdeSuelo == null ? null : `hoy ${formatGainPct(desdeSuelo)} sobre el suelo`,
      pendiente: true,
    } satisfies CeldaDato,
  };
}

function EnCurso() {
  return (
    <span className="mt-0.5 block w-fit rounded-md border border-btc/40 bg-btc/10 px-1.5 py-px text-[9px] font-bold uppercase leading-tight tracking-wide text-btc">
      Ciclo actual · en curso
    </span>
  );
}

function HalvingMobileCard({ halving, fila: f }: { halving: Halving; fila: ReturnType<typeof fila> }) {
  return (
    <div
      className={cx(
        'liquid-subcard rounded-xl p-3',
        halving.actual && 'ring-1 ring-btc/40',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block font-bold text-primary">Ciclo {halving.year}</span>
          {halving.actual && <EnCurso />}
        </span>
        <span className="shrink-0 text-xs text-muted">{halving.reward}</span>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
        <Celda etiqueta="Suelo" c={f.suelo} tono="text-primary" />
        <Celda etiqueta="Halving" c={f.halving} tono="text-primary" />
        <Celda etiqueta="Techo" c={f.techo} tono="text-primary" />
      </div>

      <div className={cx('mt-2.5 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5', f.revalorizacion.pendiente ? 'bg-white/5' : 'bg-bull/10')}>
        <span className="text-[10px] text-muted">Del suelo al techo</span>
        <span className="text-right">
          <span className={cx('block text-sm font-bold', f.revalorizacion.pendiente ? 'font-sans text-xs text-muted' : 'font-mono text-bull')}>
            {f.revalorizacion.valor}
          </span>
          {f.revalorizacion.nota && (
            <span className="block text-[10px] font-normal text-muted">{f.revalorizacion.nota}</span>
          )}
        </span>
      </div>
    </div>
  );
}

function Celda({ etiqueta, c, tono }: { etiqueta: string; c: CeldaDato; tono: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[10px] text-muted">{etiqueta}</span>
      <strong
        className={cx(
          'mt-0.5 block text-xs',
          c.pendiente ? 'font-sans text-[11px] font-semibold leading-tight text-muted' : `truncate font-mono ${tono}`,
        )}
      >
        {c.valor}
      </strong>
      {c.nota && <span className="mt-0.5 block text-[9px] leading-tight text-muted">{c.nota}</span>}
    </span>
  );
}

function CeldaTabla({ c, tono, bold }: { c: CeldaDato; tono: string; bold?: boolean }) {
  return (
    <td className={cx('py-3 pr-2 text-right font-mono', c.pendiente ? 'text-muted' : tono, bold && !c.pendiente && 'font-bold')}>
      {c.valor}
      {c.nota && <span className="block font-sans text-[10px] font-normal text-muted">{c.nota}</span>}
    </td>
  );
}

function Legend() {
  return <div className="mt-2 flex flex-wrap justify-center gap-4 text-[11px] text-muted">
    {[[SERIE_AZUL, 'Picos'], [SERIE_VIOLETA, 'Suelos'], ['#f59e0b', 'Actual']].map(([color, label]) => <span key={label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{label}</span>)}
  </div>;
}

