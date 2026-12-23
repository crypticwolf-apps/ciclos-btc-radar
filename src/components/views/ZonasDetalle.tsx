import type { ReactNode } from 'react';
import { Blocks, CandlestickChart, ChartNoAxesCombined, Coins, Landmark, Repeat2, Thermometer, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/format';
import type { MarketData } from '@/types';
import { Columnas, type ItemColumna } from '@/components/layout/Columnas';
import { Zona } from '@/components/layout/Zona';
import { DeferUntilVisible } from '@/components/ui/DeferUntilVisible';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { EnVista } from '@/components/ui/EnVista';
import { HalvingCountdown } from '@/components/ui/HalvingCountdown';
import { GraficoCiclosCard, HistoricoHalvingsCard } from '@/components/sections/CyclesSection';
import { DondeEstaCadaCicloCard, SamePointCard } from '@/components/views/CyclesComparisonView';
import { PriceChartCard } from '@/components/sections/PriceChartCard';
import { PrecioEnVivo } from '@/components/ui/PrecioEnVivo';
import { FaseActualCard } from '@/components/sections/FaseActualCard';
import { TermometroCard } from '@/components/sections/TermometroCard';
import { MiedoCodiciaCard } from '@/components/sections/MiedoCodiciaCard';
import { AltseasonResumen } from '@/components/altseason/AltseasonResumenCard';
import { CuadroAltseason } from '@/components/altseason/AltseasonView';
import { DesgloseCard } from '@/components/sections/SummarySection';
import { ScoreHistoryCard } from '@/components/sections/ScoreHistoryCard';
import { hayTemperatura, useScoreHistory } from '@/hooks/useScoreHistory';
import { MarketPressureCard } from '@/components/sections/MarketPressureCard';
import { LeverageCard } from '@/components/sections/LeverageCard';
import { NetworkCard } from '@/components/sections/NetworkCard';
import { DrawdownsSection } from '@/components/sections/DrawdownsSection';
import { AtalayaCard } from '@/components/sections/AtalayaCard';
import { RisingFloorSection } from '@/components/sections/RisingFloorSection';
import { SmartMoneySection } from '@/components/sections/SmartMoneySection';
import { RsiFearSection } from '@/components/sections/RsiFearSection';
import { OnchainSection } from '@/components/sections/OnchainSection';
import { MacroSection } from '@/components/sections/MacroSection';

// =============================================================================
// Las zonas de la hoja de escritorio (views/HojaEscritorio): cada cuadro en su
// sitio, el mismo que en las pestañas del móvil, y una sola vez.
//
//   · Ciclos, en dos bloques seguidos, cada uno cuadrado por su cuenta:
//       – el ciclo de Bitcoin: el precio en vivo con su gráfico, los ciclos, el
//         halving y su histórico, la fase actual y la comparativa de ciclos;
//       – el Altseason, con su título, y el ranking de altcoins a todo el ancho
//         al final.
//     Antes iban en un solo reparto y el cuadrado mezclaba los dos: arriba, al
//     lado del precio, salían cuadros del Altseason antes que su marcador.
//   · Temperatura: el termómetro (con qué la sube y qué la baja dentro), su
//     evolución, la fase día a día y el desglose por bloques.
//   · Análisis, en tres bloques como las subpestañas del móvil: Mercado (con el
//     miedo y codicia), On-chain y Macro (la liquidez y el entorno macro).
//
// Cada cuadro se monta al acercarse a pantalla (o a los pocos segundos), para
// que la hoja abra rápido. `alto` es lo que mide cada uno en escritorio: su hueco
// de espera ocupa lo mismo y al montarse no empuja a los de debajo. `grafico`,
// el alto de su gráfico, que crece si hay que alargar el cuadro para cuadrar.
// =============================================================================

export function ZonasDetalle({ data }: { data: MarketData }) {
  // ¿Guarda el servidor el histórico de la temperatura? Mientras se sabe, sí.
  const historial = useScoreHistory().data?.data;
  // Sin histórico guardado ni reconstruido (si falla la reconstrucción), la evolución no sale.
  const sinHistorial = historial != null && !hayTemperatura(historial);
  // La temperatura y la fase de ahora: el punto de hoy de su evolución.
  const actual = { opportunity: data.opportunity, fase: data.fase.id, precio: data.bitcoin.precio };

  const bitcoin: ItemColumna[] = [
    { clave: 'precio', alto: 710, grafico: 320, nodo: <PriceChartCard cabecera={<PrecioEnVivo data={data} />} /> },
    { clave: 'grafico', alto: 528, grafico: 320, nodo: <GraficoCiclosCard data={data} /> },
    { clave: 'halving', alto: 248, nodo: <HalvingCountdown info={data.halvingInfo} /> },
    { clave: 'halvings', alto: 512, nodo: <HistoricoHalvingsCard data={data} /> },
    { clave: 'fase', alto: 760, grafico: 260, nodo: <FaseActualCard fase={data.fase} /> },
    {
      clave: 'donde',
      alto: 342,
      ancla: 'zona-comparativa',
      nodo: <EnVista>{(visible) => <DondeEstaCadaCicloCard data={data} vivo={visible} />}</EnVista>,
    },
    { clave: 'mismo-punto', alto: 419, nodo: <SamePointCard data={data} /> },
  ];

  const altseason: ItemColumna[] = [
    { clave: 'altseason', alto: 404, grafico: 200, nodo: <AltseasonResumen /> },
    { clave: 'senales-favor', alto: 206, nodo: <CuadroAltseason parte="senales-favor" /> },
    { clave: 'senales-contra', alto: 206, nodo: <CuadroAltseason parte="senales-contra" /> },
    { clave: 'metricas', alto: 311, nodo: <CuadroAltseason parte="metricas" /> },
    { clave: 'categorias', alto: 886, nodo: <CuadroAltseason parte="categorias" /> },
    { clave: 'amplitud', alto: 570, grafico: 256, nodo: <CuadroAltseason parte="amplitud" /> },
    { clave: 'componentes', alto: 578, nodo: <CuadroAltseason parte="componentes" /> },
    // Una tabla de nueve columnas: a todo el ancho y al final.
    { clave: 'ranking', alto: 937, ancho: true, alFinal: true, nodo: <CuadroAltseason parte="ranking" /> },
  ];

  // Qué reduce y qué aumenta el riesgo van dentro del termómetro, y el desglose,
  // en su columna con los bloques de dos en dos: así la zona cuadra sin dejar el
  // termómetro flotando en un cuadro estirado ni huecos entre los bloques.
  const temperatura: ItemColumna[] = [
    { clave: 'termometro', alto: 775, grafico: 300, nodo: <TermometroCard data={data} motivos /> },
    // Sin histórico guardado en el servidor (sin Redis), la evolución no sale:
    // fuera del reparto, o dejaba un hueco del alto de una columna.
    ...(sinHistorial
      ? []
      : [{ clave: 'evolucion', alto: 414, grafico: 240, nodo: <ScoreHistoryCard parte="temperatura" actual={actual} /> }]),
    { clave: 'fase-dia', alto: 619, grafico: 256, nodo: <ScoreHistoryCard parte="fase" actual={actual} /> },
    // Con la evolución, el desglose va en su columna; sin ella, solo quedarían
    // tres cuadros que no cuadran: el termómetro y la fase, uno junto al otro, y
    // el desglose a todo el ancho debajo.
    sinHistorial
      ? { clave: 'desglose', alto: 520, ancho: true, alFinal: true, nodo: <DesgloseCard data={data} columnas="ancho" /> }
      : { clave: 'desglose', alto: 923, nodo: <DesgloseCard data={data} columnas="dos" /> },
  ];

  // Análisis, en tres bloques como las subpestañas del móvil: el mercado, la
  // cadena y el entorno macro, cada uno cuadrado por su cuenta.
  const mercado: ItemColumna[] = [
    // Atalaya AI, el análisis del día: a todo el ancho y el primero, como en el móvil.
    { clave: 'atalaya', alto: 420, ancho: true, nodo: <AtalayaCard /> },
    // Con datos en vivo: solo los piden mientras se ven.
    { clave: 'presion', alto: 251, nodo: <EnVista>{(vivo) => <MarketPressureCard vivo={vivo} />}</EnVista> },
    { clave: 'apalancamiento', alto: 411, nodo: <EnVista>{(vivo) => <LeverageCard data={data} vivo={vivo} />}</EnVista> },
    { clave: 'miedo', alto: 483, nodo: <MiedoCodiciaCard data={data} /> },
    { clave: 'rsi', alto: 483, grafico: 256, nodo: <RsiFearSection data={data} parte="rsi" /> },
    { clave: 'caidas', alto: 673, grafico: 320, nodo: <DrawdownsSection data={data} /> },
    { clave: 'suelo', alto: 519, grafico: 320, nodo: <RisingFloorSection data={data} /> },
  ];

  const onchain: ItemColumna[] = [
    { clave: 'red', alto: 274, nodo: <NetworkCard /> },
    { clave: 'divergencia', alto: 488, grafico: 256, nodo: <SmartMoneySection data={data} /> },
    { clave: 'valoracion', alto: 373, nodo: <OnchainSection parte="valoracion" /> },
    { clave: 'actividad', alto: 179, nodo: <OnchainSection parte="actividad" /> },
    { clave: 'stablecoins', alto: 239, nodo: <OnchainSection parte="liquidez" /> },
  ];

  // El ciclo de liquidez M2 y, a todo el ancho, el entorno macro: diecinueve
  // fichas, cada grupo en su fila. En una columna sería tan alto que
  // descuadraría la zona.
  const macro: ItemColumna[] = [
    { clave: 'liquidez', alto: 539, grafico: 320, nodo: <MacroSection data={data} parte="liquidez" /> },
    { clave: 'macro', alto: 1410, ancho: true, alFinal: true, nodo: <MacroSection data={data} parte="tablero" /> },
  ];

  return (
    <>
      <Zona id="ciclos" titulo="Ciclos" icono={Repeat2}>
        <Columnas items={diferir(bitcoin)} />
        <Bloque id="zona-altseason" titulo="Altseason">
          {/* En tres o cuatro columnas sus cuadros de texto (señales,
              categorías) quedaban cortos y con hueco al pie; en dos, cuadra. */}
          <Columnas items={diferir(altseason)} maxColumnas={2} />
        </Bloque>
      </Zona>
      <Zona id="temperatura" titulo="Temperatura" icono={Thermometer}>
        {/* Cuatro cuadros de alturas muy distintas: en tres o cuatro columnas
            no cuadraban sin dejar huecos. En dos, el termómetro y el desglose a
            un lado y los dos gráficos, que crecen, al otro. */}
        <Columnas items={diferir(temperatura)} maxColumnas={2} />
      </Zona>
      <Zona id="analisis" titulo="Análisis" icono={ChartNoAxesCombined}>
        <Bloque id="zona-mercado" titulo="Mercado" icono={CandlestickChart} primero>
          <Columnas items={diferir(mercado)} maxColumnas={3} />
        </Bloque>
        <Bloque id="zona-onchain" titulo="On-chain" icono={Blocks}>
          {/* Un solo gráfico entre cinco cuadros: en dos columnas es él quien
              crece para cuadrar; en más, quedaban huecos al pie. */}
          <Columnas items={diferir(onchain)} maxColumnas={2} />
        </Bloque>
        <Bloque id="zona-macro" titulo="Macro" icono={Landmark}>
          <Columnas items={diferir(macro)} />
        </Bloque>
      </Zona>
    </>
  );
}

/**
 * Un bloque dentro de una zona, con un título aún más fino que el de la zona.
 * Un `div` y no una sección: los cuadros siguen siendo de su zona.
 */
function Bloque({
  id,
  titulo,
  icono: Icono = Coins,
  primero = false,
  children,
}: {
  id: string;
  titulo: string;
  icono?: LucideIcon;
  /** El primero de su zona, justo bajo su título: sin aire de más encima. */
  primero?: boolean;
  children: ReactNode;
}) {
  return (
    <div id={id} className={cx(primero ? 'mt-1' : 'mt-6', 'scroll-mt-20')}>
      <h3 className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
        <Icono size={13} strokeWidth={2.5} className="text-btc" aria-hidden="true" />
        {titulo}
        <span className="h-px flex-1 bg-gradient-to-r from-orange-400/35 via-orange-400/10 to-transparent" aria-hidden="true" />
      </h3>
      {children}
    </div>
  );
}

/** Cada cuadro, montado al acercarse a pantalla; mientras, su hueco aproximado. */
function diferir(items: ItemColumna[]): ItemColumna[] {
  return items.map((it) => ({
    ...it,
    nodo: (
      <DeferUntilVisible minHeight={it.alto ?? 300} placeholder={<Skeleton className="h-full min-h-[inherit]" />}>
        {it.nodo}
      </DeferUntilVisible>
    ),
  }));
}
