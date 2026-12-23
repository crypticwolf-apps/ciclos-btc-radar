import { memo, type CSSProperties, type ReactNode, type Ref } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import type { MarketData } from '@/types';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useLiveSpot } from '@/hooks/useRealtime';
import { useEnVista } from '@/hooks/useEnVista';
import { useAltseason } from '@/hooks/useAltseason';
import { useAtalaya } from '@/hooks/useAtalaya';
import { scrollToAnchor } from '@/hooks/useAppNavigation';
import { cx, formatPercent } from '@/lib/format';
import { riesgoDe } from '@/lib/score/opportunityScore';
import { limitarScore, tramoDe } from '@/components/ui/TermometroCristal';
import { ZONAS_MIEDO_CODICIA, zonaMiedoCodicia } from '@/lib/sentiment/miedoCodicia';
import { ALTSEASON_ZONES, altseasonZoneIndex } from '@/lib/altseason/score';
import { PHASES } from '@/data/phases';
import { EmblemaAtalaya } from '@/components/ui/EmblemaAtalaya';
import { ConCifras, EtiquetaTono, MarcoAtalaya, NombreAtalaya } from '@/components/sections/AtalayaPiezas';

// =============================================================================
// Escritorio: la franja de arriba de la hoja, con las seis cifras que se miran
// de un vistazo (el precio, la fase, la temperatura, el miedo y codicia, el
// Altseason y el entorno macro). Cada una lleva a su cuadro, más abajo. Y
// debajo, el titular de Atalaya AI, que también lleva al suyo: el análisis del
// día queda muy abajo en la hoja y sin esto no se veía al entrar.
//
// No es un cuadro más: es el resumen de lo que hay debajo, como la pantalla de
// Inicio en el móvil, que no la lleva.
// =============================================================================

export const FranjaResumen = memo(function FranjaResumen({ data }: { data: MarketData }) {
  const fg = data.indicators.fearGreed;
  const zonaFg = fg == null ? null : ZONAS_MIEDO_CODICIA[zonaMiedoCodicia(fg, data.indicators.fearGreedLabel)]!;
  const riesgo = riesgoDe(Math.round(limitarScore(data.opportunity.score)));
  const tramo = tramoDe(riesgo);

  const ind = data.macro.indicadores;
  const favor = ind.filter((i) => i.estado === 'positivo').length;
  const contra = ind.filter((i) => i.estado === 'negativo').length;
  const neutral = ind.length - favor - contra;

  return (
    // Con el cristal de las tarjetas, pero no es una (no lleva título ni se
    // pliega): una barra de enlaces a los cuadros.
    <nav aria-label="Resumen del mercado" className="glass animate-fade-in overflow-hidden rounded-3xl">
      <ul className="grid grid-cols-6">
        <CeldaPrecio data={data} />
        <Celda titulo="Fase del ciclo" destino="fase-actual" pista="Ir a la fase actual">
          <Valor>{data.fase.nombre}</Valor>
          {/* Las siete fases del ciclo, en orden, con la de ahora encendida. */}
          <span className="mt-auto flex gap-1 pt-2" aria-hidden="true">
            {Object.values(PHASES).map((f) => (
              <span
                key={f.id}
                className="h-1.5 flex-1 rounded-full"
                style={
                  f.id === data.fase.id
                    ? { background: f.color, boxShadow: `0 0 8px ${f.color}66` }
                    : { background: 'var(--termo-celda-borde)' }
                }
              />
            ))}
          </span>
        </Celda>
        <Celda titulo="Temperatura" destino="zona-temperatura" pista="Ir a la temperatura del mercado">
          <Valor>
            <span className="font-mono tabular-nums">{riesgo}</span>
            <span className="ml-1.5 text-sm font-bold text-secondary">{data.opportunity.etiqueta}</span>
          </Valor>
          <Barra color={tramo.color} valor={riesgo} />
        </Celda>
        <Celda titulo="Miedo y codicia" destino="miedo-codicia" pista="Ir al miedo y codicia">
          {fg == null || !zonaFg ? (
            <Valor>—</Valor>
          ) : (
            <>
              <Valor>
                <span className="font-mono tabular-nums">{Math.round(fg)}</span>
                <span className="ml-1.5 text-sm font-bold text-secondary">{zonaFg.nombre}</span>
              </Valor>
              <Barra color={zonaFg.color} valor={fg} />
            </>
          )}
        </Celda>
        <CeldaAltseason />
        <Celda titulo="Entorno macro" destino="zona-macro" pista="Ir al entorno macro">
          {ind.length === 0 ? (
            <Valor>—</Valor>
          ) : (
            <>
              <Valor>
                {favor / ind.length >= 0.6 ? 'Acompaña' : contra / ind.length >= 0.4 ? 'Pesa' : 'Mixto'}
                <span className="ml-1.5 text-sm font-bold text-secondary">
                  {favor} de {ind.length} a favor
                </span>
              </Valor>
              <span className="mt-auto block pt-2">
                <span
                  className="termo-celda flex h-1.5 overflow-hidden rounded-full"
                  role="img"
                  aria-label={`${favor} a favor, ${neutral} neutrales y ${contra} en contra`}
                >
                  <span className="bg-emerald-500" style={{ width: `${(favor / ind.length) * 100}%` }} />
                  <span className="bg-slate-400" style={{ width: `${(neutral / ind.length) * 100}%` }} />
                  <span className="bg-red-500" style={{ width: `${(contra / ind.length) * 100}%` }} />
                </span>
              </span>
            </>
          )}
        </Celda>
      </ul>
      <LineaAtalaya />
    </nav>
  );
});

/** El precio en vivo: lo único de la franja que se redibuja con cada precio. */
function CeldaPrecio({ data }: { data: MarketData }) {
  const { formatFromUsd } = useCurrency();
  const [ref, visible] = useEnVista<HTMLLIElement>();
  const spot = useLiveSpot(visible);
  const precio = spot.isLive ? spot.ticker!.priceUsd : data.bitcoin.precio;
  const cambio = spot.isLive ? spot.ticker!.changePct24h : data.bitcoin.cambio24h;
  const sube = (cambio ?? 0) >= 0;
  return (
    <Celda titulo="Precio BTC" destino="zona-ciclos" pista="Ir al precio de Bitcoin" refLi={ref}>
      <Valor>
        <span className="font-mono tabular-nums">{formatFromUsd(precio)}</span>
      </Valor>
      {cambio == null ? (
        <span className="mt-auto pt-1.5 text-xs font-bold text-muted">24 h: —</span>
      ) : (
        <span className="mt-auto block pt-1.5">
          <span
            className={cx(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold',
              sube ? 'bg-bull/15 text-emerald-700 dark:text-bull' : 'bg-bear/15 text-red-700 dark:text-bear',
            )}
          >
            {sube ? <ArrowUpRight size={13} aria-hidden="true" /> : <ArrowDownRight size={13} aria-hidden="true" />}
            {formatPercent(cambio)} en 24 h
          </span>
        </span>
      )}
    </Celda>
  );
}

/** El Altseason: su propia consulta, la misma que su zona (no se repite). */
function CeldaAltseason() {
  const result = useAltseason().data?.data?.result;
  const score = result?.score ?? null;
  const zona = score != null && Number.isFinite(score) ? ALTSEASON_ZONES[altseasonZoneIndex(score)] : null;
  return (
    <Celda titulo="Altseason" destino="zona-altseason" pista="Ir al Altseason">
      {!result || score == null || !zona ? (
        <Valor>—</Valor>
      ) : (
        <>
          <Valor>
            <span className="font-mono tabular-nums">{Math.round(score)}</span>
            <span className="ml-1.5 text-sm font-bold text-secondary">{result.classification}</span>
          </Valor>
          <Barra color={zona.color} valor={score} />
        </>
      )}
    </Celda>
  );
}

/** El titular del análisis del día, a todo el ancho. Sin análisis, no sale. */
function LineaAtalaya() {
  const q = useAtalaya();
  const a = q.data?.data?.analisis;
  // Mientras llega, su hueco: si no, al aparecer empujaba la hoja entera.
  if (q.isLoading) return <div className="h-[61px]" />;
  if (!a) return null;
  return (
    <MarcoAtalaya tono={a.tono}>
      <a
        href="#atalaya-ai"
        title="Ir al análisis del día"
        onClick={(event) => {
          event.preventDefault();
          scrollToAnchor('atalaya-ai');
        }}
        className="atalaya-linea group flex items-center gap-3 px-4 py-2.5 2xl:px-5"
      >
        <EmblemaAtalaya className="h-10 w-10" />
        <span className="shrink-0 text-base font-extrabold tracking-tight">
          <NombreAtalaya />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-primary">
          <ConCifras texto={a.titular} className="atalaya-cifra font-bold" />
        </span>
        <EtiquetaTono tono={a.tono} />
        <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-secondary transition-colors group-hover:text-btc">
          Leer
          <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </a>
    </MarcoAtalaya>
  );
}

function Celda({
  titulo,
  destino,
  pista,
  refLi,
  children,
}: {
  titulo: string;
  /** El id del cuadro (o de la zona) al que lleva. */
  destino: string;
  pista: string;
  refLi?: Ref<HTMLLIElement>;
  children: ReactNode;
}) {
  return (
    <li ref={refLi} className="min-w-0 border-l border-[var(--surface-border)] first:border-l-0">
      <a
        href={`#${destino}`}
        title={pista}
        onClick={(event) => {
          event.preventDefault();
          scrollToAnchor(destino);
        }}
        className="group flex h-full flex-col px-4 py-3 transition-colors hover:bg-[var(--surface-soft)] focus-visible:bg-[var(--surface-soft)] 2xl:px-5"
      >
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted transition-colors group-hover:text-btc">
          {titulo}
        </span>
        {children}
      </a>
    </li>
  );
}

function Valor({ children }: { children: ReactNode }) {
  return <span className="mt-1 text-lg font-extrabold leading-tight text-primary 2xl:text-xl">{children}</span>;
}

/** Una barra fina del color de su zona; con `valor`, llena hasta él (0-100). */
function Barra({ color, valor }: { color: string; valor?: number }) {
  const ancho = valor == null ? 100 : Math.max(4, Math.min(100, valor));
  return (
    <span className="mt-auto block pt-2" aria-hidden="true">
      <span className="termo-celda block h-1.5 overflow-hidden rounded-full">
        <span
          className="block h-full rounded-full"
          style={{ width: `${ancho}%`, background: color, boxShadow: `0 0 8px ${color}66` } as CSSProperties}
        />
      </span>
    </span>
  );
}
