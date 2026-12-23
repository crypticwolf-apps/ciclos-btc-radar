import { lazy, Suspense } from 'react';
import type { CyclesSubview, MarketData } from '@/types';
import { CyclesSection } from '@/components/sections/CyclesSection';
import { SegmentedControl } from '@/components/ui/Controls';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { DeferUntilVisible } from '@/components/ui/DeferUntilVisible';
import { EnVista } from '@/components/ui/EnVista';

// El gráfico del precio, el Altseason y la comparativa de ciclos se cargan solo
// al abrirlos: no entran en el bundle inicial (el gráfico arrastra la librería
// de charts).
const PriceChartCard = lazy(() =>
  import('@/components/sections/PriceChartCard').then((m) => ({ default: m.PriceChartCard })),
);
const AltseasonView = lazy(() =>
  import('@/components/altseason/AltseasonView').then((m) => ({ default: m.AltseasonView })),
);
const DondeEstaCadaCicloCard = lazy(() =>
  import('@/components/views/CyclesComparisonView').then((m) => ({ default: m.DondeEstaCadaCicloCard })),
);
const SamePointCard = lazy(() =>
  import('@/components/views/CyclesComparisonView').then((m) => ({ default: m.SamePointCard })),
);

// =============================================================================
// Pestaña CICLOS con sus dos subapartados (en el móvil; en escritorio no hay
// pestañas: todo va en una hoja, views/HojaEscritorio): Ciclo BTC, con la
// comparativa de ciclos al final (antes era una tercera subpestaña), y Altseason.
//
// La navegación interna SUSTITUYE el contenido (no apila las secciones) y solo
// monta la vista activa, así que el DOM no acumula lo que no se está viendo.
// =============================================================================

const SUBVIEWS: { value: CyclesSubview; label: string }[] = [
  { value: 'bitcoin', label: 'Ciclo BTC' },
  { value: 'altseason', label: 'Altseason' },
];

interface CyclesViewProps {
  data: MarketData;
  sub: CyclesSubview;
  onSubChange: (sub: CyclesSubview) => void;
}

export function CyclesView({ data, sub, onSubChange }: CyclesViewProps) {
  return (
    <div className="space-y-3 sm:space-y-4">
      <nav aria-label="Apartados de Ciclos">
        <SegmentedControl<CyclesSubview>
          size="sm"
          value={sub}
          onChange={onSubChange}
          options={SUBVIEWS}
          className="w-full [&>button]:min-h-11 [&>button]:flex-1 [&>button]:px-1 [&>button]:text-xs min-[380px]:[&>button]:text-sm"
        />
      </nav>

      {sub === 'bitcoin' && (
        <>
          {/* El precio, lo primero (antes estaba al final de Inicio). */}
          <CyclesSection
            data={data}
            precio={
              <Suspense fallback={<Skeleton className="h-[360px]" />}>
                <PriceChartCard />
              </Suspense>
            }
            comparativa={[
              {
                clave: 'donde',
                // Adonde llevan los enlaces de la antigua subpestaña Comparativa.
                ancla: 'zona-comparativa',
                nodo: (
                  <DeferUntilVisible minHeight={342}>
                    <Suspense fallback={<Skeleton className="h-[342px]" />}>
                      {/* Los precios del Altseason en vivo, solo mientras se ve. */}
                      <EnVista>{(visible) => <DondeEstaCadaCicloCard data={data} vivo={visible} />}</EnVista>
                    </Suspense>
                  </DeferUntilVisible>
                ),
              },
              {
                clave: 'mismo-punto',
                nodo: (
                  <DeferUntilVisible minHeight={419}>
                    <Suspense fallback={<Skeleton className="h-[419px]" />}>
                      <SamePointCard data={data} />
                    </Suspense>
                  </DeferUntilVisible>
                ),
              },
            ]}
          />
        </>
      )}

      {sub === 'altseason' && (
        <Suspense fallback={<Skeleton className="h-[520px]" />}>
          <AltseasonView />
        </Suspense>
      )}
    </div>
  );
}
