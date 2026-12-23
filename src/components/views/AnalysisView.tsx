import type { AnalisisSubview, MarketData } from '@/types';
import { DeferUntilVisible } from '@/components/ui/DeferUntilVisible';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { SegmentedControl } from '@/components/ui/Controls';
import { Columnas, type ItemColumna } from '@/components/layout/Columnas';
import { MarketPressureCard } from '@/components/sections/MarketPressureCard';
import { LeverageCard } from '@/components/sections/LeverageCard';
import { NetworkCard } from '@/components/sections/NetworkCard';
import { DrawdownsSection } from '@/components/sections/DrawdownsSection';
import { RisingFloorSection } from '@/components/sections/RisingFloorSection';
import { SmartMoneySection } from '@/components/sections/SmartMoneySection';
import { RsiFearSection } from '@/components/sections/RsiFearSection';
import { OnchainSection } from '@/components/sections/OnchainSection';
import { MacroSection } from '@/components/sections/MacroSection';
import { AtalayaCard } from '@/components/sections/AtalayaCard';

// =============================================================================
// Pestaña ANÁLISIS (móvil) con sus tres subapartados, como Ciclos:
//
//   · Mercado: Atalaya AI (el análisis del día), presión, apalancamiento,
//     miedo y codicia, RSI, caídas y suelos;
//   · On-chain: la red, la divergencia de ballenas y retail, la valoración del
//     ciclo, la actividad y la liquidez en stablecoins;
//   · Macro: el entorno macro y el ciclo de liquidez M2.
//
// Antes eran quince cuadros seguidos, más de 8.000 px de desplazamiento. Solo
// se monta el subapartado activo, y cada cuadro, al acercarse a pantalla. En
// escritorio estos cuadros van en la hoja única (views/ZonasDetalle), en los
// mismos tres bloques.
// =============================================================================

const SUBVIEWS: { value: AnalisisSubview; label: string }[] = [
  { value: 'mercado', label: 'Mercado' },
  { value: 'onchain', label: 'On-chain' },
  { value: 'macro', label: 'Macro' },
];

export function AnalysisView({
  data,
  sub = 'mercado',
  onSubChange,
}: {
  data: MarketData;
  sub?: AnalisisSubview;
  onSubChange?: (sub: AnalisisSubview) => void;
}) {
  // `alto`: lo que mide cada cuadro en un móvil, para que su hueco de espera
  // ocupe lo mismo y nada salte al montarse.
  const grupos: Record<AnalisisSubview, ItemColumna[]> = {
    mercado: [
      // Atalaya AI, el análisis del día, el primero (no sale sin la clave de DeepSeek).
      { clave: 'atalaya', alto: 2200, nodo: <AtalayaCard /> },
      { clave: 'presion', alto: 347, nodo: <MarketPressureCard /> },
      { clave: 'apalancamiento', alto: 610, nodo: <LeverageCard data={data} /> },
      { clave: 'miedo', alto: 456, nodo: <RsiFearSection data={data} parte="miedo" /> },
      { clave: 'rsi', alto: 543, nodo: <RsiFearSection data={data} parte="rsi" /> },
      { clave: 'caidas', alto: 656, nodo: <DrawdownsSection data={data} /> },
      { clave: 'suelo', alto: 439, nodo: <RisingFloorSection data={data} /> },
    ],
    onchain: [
      { clave: 'red', alto: 394, nodo: <NetworkCard /> },
      { clave: 'divergencia', alto: 668, nodo: <SmartMoneySection data={data} /> },
      { clave: 'onchain', alto: 979, nodo: <OnchainSection /> },
    ],
    macro: [
      { clave: 'macro', alto: 2696, nodo: <MacroSection data={data} parte="tablero" /> },
      { clave: 'liquidez', alto: 470, nodo: <MacroSection data={data} parte="liquidez" /> },
    ],
  };
  const items = grupos[sub].map((it) => ({ ...it, nodo: <Lazy alto={it.alto ?? 300}>{it.nodo}</Lazy> }));

  return (
    <div className="space-y-3 sm:space-y-4">
      {onSubChange && (
        <nav aria-label="Apartados de Análisis">
          <SegmentedControl<AnalisisSubview>
            size="sm"
            value={sub}
            onChange={onSubChange}
            options={SUBVIEWS}
            className="w-full [&>button]:min-h-11 [&>button]:flex-1 [&>button]:px-1 [&>button]:text-xs min-[380px]:[&>button]:text-sm"
          />
        </nav>
      )}
      <Columnas key={sub} items={items} />
    </div>
  );
}

function Lazy({ alto, children }: { alto: number; children: React.ReactNode }) {
  return (
    <DeferUntilVisible minHeight={alto} placeholder={<Skeleton className="h-full min-h-[inherit]" />}>
      {children}
    </DeferUntilVisible>
  );
}
