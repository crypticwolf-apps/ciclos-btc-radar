import type { CyclePhase } from '@/types';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { CyclePhaseBadge } from '@/components/ui/CyclePhaseBadge';
import { RuedaFase } from '@/components/ui/RuedaFase';
import { CyclePhaseDetail } from './shared/CyclePhaseDetail';

/**
 * «Fase actual»: la rueda de fases y, debajo, sus señales, oportunidades y
 * riesgos. En el móvil va en Ciclos → Ciclo BTC; en escritorio, arriba del todo.
 * Con id: el botón «Ver fase del ciclo» de Inicio lleva directo aquí.
 */
export function FaseActualCard({ fase }: { fase: CyclePhase }) {
  return (
    <CollapsibleCard
      id="fase-actual"
      titleClassName="text-primary"
      title="Fase actual"
      subtitle="Señales, oportunidades y riesgos de esta fase"
      // La etiqueta, solo plegada: abierta, la rueda ya dice la fase (antes salía
      // tres veces seguidas: etiqueta, rótulo del aro y centro).
      badge={<CyclePhaseBadge fase={fase} />}
      badgeSoloCerrada
    >
      {/* En escritorio, si hay que alargar el cuadro para cuadrar la columna,
          crece este hueco y la rueda queda centrada en él (layout/Columnas). */}
      <div data-crece className="mb-4 flex flex-col justify-center">
        <RuedaFase fase={fase} />
      </div>
      <CyclePhaseDetail fase={fase} />
    </CollapsibleCard>
  );
}
