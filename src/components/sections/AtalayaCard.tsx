import type { ReactNode } from 'react';
import {
  Binoculars,
  Blocks,
  CandlestickChart,
  Coins,
  Gauge,
  Landmark,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';
import { useAtalaya } from '@/hooks/useAtalaya';
import { CollapsibleCard, SubTitulo } from '@/components/ui/Collapsible';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';
import { EmblemaAtalaya } from '@/components/ui/EmblemaAtalaya';
import { varsZona } from '@/components/ui/zonasLiquidas';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { cx } from '@/lib/format';
import type { TonoAnalisis } from '@/types/atalaya';
import { ORDEN_TONOS, TONO, fechaAnalisis, horaAnalisis, nombreModelo, temaPunto, type TemaPunto } from './atalayaComun';
import { ConCifras, EtiquetaTono, MarcoAtalaya, NombreAtalaya } from './AtalayaPiezas';

// =============================================================================
// Atalaya AI: el análisis del día, completo.
//
// Lo escribe cada mañana un modelo de DeepSeek con los datos de esta web (el
// servidor comprueba que no use ninguna cifra que no esté en ellos). En el
// móvil va el primero de Análisis → Mercado; en escritorio, a todo el ancho al
// principio del bloque Mercado. Sin la clave de DeepSeek en el servidor, no sale.
//
// De arriba abajo, lo que se lee de un vistazo primero: el titular con el tono
// del día, los temas (cada uno con su icono) y, al final, riesgos y qué vigilar.
// =============================================================================

const ICONO: Record<TemaPunto, LucideIcon> = {
  ciclo: CandlestickChart,
  temperatura: Thermometer,
  sentimiento: Gauge,
  derivados: Scale,
  onchain: Blocks,
  macro: Landmark,
  altcoins: Coins,
  otro: Sparkles,
};

/** Las columnas de los temas en escritorio según cuántos sean (3-7), sin dejar huecos. */
function rejilla(n: number): string {
  if (n === 3) return 'lg:grid-cols-3';
  if (n === 6) return 'lg:grid-cols-2 xl:grid-cols-3';
  if (n === 4) return 'lg:grid-cols-2 2xl:grid-cols-4';
  return 'lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2';
}

export function AtalayaCard() {
  const q = useAtalaya();
  const res = q.data?.data;

  if (q.isLoading) return <Skeleton className="h-[2200px] lg:h-[880px]" />;
  if (res && !res.configured) return null;
  const a = res?.analisis;
  if (!a) {
    return (
      <MarcoAtalaya tono="neutral">
        <CuadroNoDisponible
          id="atalaya-ai"
          title="Atalaya AI"
          emblema={<EmblemaAtalaya className="h-12 w-12" />}
          className="atalaya"
          fuente="DeepSeek"
          onRetry={() => void q.refetch()}
        >
          El análisis de hoy todavía no está listo. Se escribe cada mañana a primera hora con los
          datos de la web; vuelve solo en cuanto esté.
        </CuadroNoDisponible>
      </MarcoAtalaya>
    );
  }

  return (
    <MarcoAtalaya tono={a.tono}>
      <CollapsibleCard
        id="atalaya-ai"
        className="atalaya"
        emblema={<EmblemaAtalaya className="h-14 w-14 lg:h-16 lg:w-16" />}
        title={<NombreAtalaya />}
        titleClassName="!text-xl !font-extrabold tracking-tight lg:!text-2xl"
        subtitle={`Análisis del día · ${fechaAnalisis(a)}`}
        info="Lo escribe cada mañana un modelo de inteligencia artificial (DeepSeek) con los datos de esta web y nada más: el servidor comprueba que todas sus cifras salgan de ellos antes de publicarlo. Describe el contexto; no predice precios ni es una recomendación de inversión."
        badge={<EtiquetaTono tono={a.tono} />}
        badgeSoloCerrada
      >
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-center lg:gap-10">
          <div className="min-w-0">
            <p className="text-balance text-[22px] font-extrabold leading-tight tracking-tight text-primary lg:text-3xl">
              <ConCifras texto={a.titular} className="atalaya-cifra font-extrabold" />
            </p>
            <p className="mt-2.5 max-w-[75ch] text-[15px] leading-relaxed text-secondary lg:text-base">
              <ConCifras texto={a.resumen} />
            </p>
          </div>
          <EscalaTono tono={a.tono} />
        </div>

        {/* En el móvil, una lista seguida, sin cajas dentro de la caja; en
            escritorio, en rejilla. */}
        <div
          className={cx(
            'mt-5 divide-y divide-white/10 border-y border-white/10 lg:grid lg:gap-3 lg:divide-y-0 lg:border-y-0',
            rejilla(a.puntos.length),
          )}
        >
          {a.puntos.map((p) => {
            const Icono = ICONO[temaPunto(p.titulo)];
            return (
              <div key={p.titulo} className="atalaya-tema flex min-w-0 gap-3 py-3.5 lg:rounded-2xl lg:p-4">
                <span className="atalaya-icono flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                  <Icono size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <SubTitulo className="text-[15px] font-bold leading-tight text-primary">{p.titulo}</SubTitulo>
                  <p className="mt-1.5 text-sm leading-relaxed text-secondary">
                    <ConCifras texto={p.texto} />
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 grid gap-3 lg:mt-3 lg:grid-cols-2">
          <Lista
            titulo="Riesgos"
            icono={<ShieldAlert size={18} className="text-red-600 dark:text-bear" aria-hidden="true" />}
            items={a.riesgos}
            clase="border-bear/30 bg-bear/[0.07]"
            punto="bg-bear"
          />
          <Lista
            titulo="Qué vigilar"
            icono={<Binoculars size={18} className="text-amber-700 dark:text-btc" aria-hidden="true" />}
            items={a.vigilar}
            clase="border-btc/30 bg-btc/[0.07]"
            punto="bg-btc"
          />
        </div>

        <p className="mt-4 flex gap-2 text-[11px] leading-relaxed text-muted">
          <ShieldCheck size={15} className="mt-px shrink-0 text-emerald-700 dark:text-bull" aria-hidden="true" />
          <span>
            <span className="font-semibold text-secondary">Cifras comprobadas con los datos de esta web.</span> Escrito por{' '}
            {nombreModelo(a.modelo)} a las {horaAnalisis(a)}. Lo redacta una inteligencia artificial: no es una
            recomendación de inversión.
          </span>
        </p>
      </CollapsibleCard>
    </MarcoAtalaya>
  );
}

/** El tono del día en su escala, con el de hoy encendido, como las leyendas de las barras. */
function EscalaTono({ tono }: { tono: TonoAnalisis }) {
  return (
    <div role="img" aria-label={`Lectura del día: ${TONO[tono].texto}`}>
      <p className="mb-2 text-xs font-semibold text-muted">Lectura del día</p>
      <div className="grid grid-cols-3 gap-1.5">
        {ORDEN_TONOS.map((t) => (
          <span
            key={t}
            style={varsZona(TONO[t])}
            className={cx(
              'flex flex-col items-center gap-1.5 rounded-xl px-1 py-2.5 text-xs font-bold',
              t === tono ? 'termo-celda-activa termo-texto' : 'termo-celda text-muted',
            )}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: TONO[t].color, opacity: t === tono ? 1 : 0.4, boxShadow: t === tono ? `0 0 10px ${TONO[t].color}` : undefined }}
            />
            {TONO[t].texto}
          </span>
        ))}
      </div>
    </div>
  );
}

function Lista({ titulo, icono, items, clase, punto }: { titulo: string; icono: ReactNode; items: string[]; clase: string; punto: string }) {
  return (
    <div className={cx('min-w-0 rounded-2xl border px-4 py-3.5', clase)}>
      <SubTitulo className="flex items-center gap-2 text-[15px] font-bold text-primary">
        {icono}
        {titulo}
      </SubTitulo>
      <ul className="mt-2.5 space-y-2">
        {items.map((t) => (
          <li key={t} className="flex gap-2.5 text-[13px] leading-relaxed text-secondary lg:text-sm lg:leading-relaxed">
            <span className={cx('mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full', punto)} aria-hidden="true" />
            <span className="min-w-0">
              <ConCifras texto={t} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
