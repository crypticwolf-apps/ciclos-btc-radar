import { memo } from 'react';
import { ArrowRight } from 'lucide-react';
import type { MacroIndicator, MarketData } from '@/types';
import { Card } from '@/components/ui/Card';
import { cx } from '@/lib/format';
import { ESTADO } from '@/components/sections/macroComun';
import { BarraReparto } from '@/components/ui/BarraReparto';

// =============================================================================
// Inicio → Entorno macro: cuántos indicadores juegan a favor y en contra de los
// activos de riesgo, tres datos clave (inflación, empleo y tipos) y un acceso
// al tablero completo, en Análisis → Macro.
// =============================================================================

/** Los tres datos clave, cada uno con su respaldo si su serie no llega. */
const CLAVE: string[][] = [
  ['pce-subyacente', 'ipc-subyacente', 'inflacion'],
  ['nominas', 'desempleo'],
  ['fedfunds', 'tipo-real'],
];

const NOMBRE_CORTO: Record<string, string> = {
  'pce-subyacente': 'PCE subyacente',
  'ipc-subyacente': 'IPC subyacente',
  inflacion: 'Inflación (IPC)',
  nominas: 'Nóminas',
  desempleo: 'Desempleo',
  fedfunds: 'Tipo de la Fed',
  'tipo-real': 'Tipo real 10 a',
};

function lectura(favor: number, contra: number, total: number): string {
  if (favor / total >= 0.6) return 'El entorno acompaña: la mayoría de indicadores favorecen a los activos de riesgo.';
  if (contra / total >= 0.4) return 'El entorno pesa: buena parte de los indicadores juegan en contra del riesgo.';
  return 'Entorno mixto: hay indicadores a favor y en contra, sin una dirección clara.';
}

// `memo`: Inicio se redibuja con cada precio en vivo y esto no depende de él.
export const MacroHomeCard = memo(function MacroHomeCard({
  macro,
  onOpen,
}: {
  macro: MarketData['macro'];
  onOpen?: () => void;
}) {
  const ind = macro.indicadores;
  const total = ind.length;
  const favor = ind.filter((i) => i.estado === 'positivo').length;
  const contra = ind.filter((i) => i.estado === 'negativo').length;
  const neutral = total - favor - contra;
  const clave = CLAVE.map((ids) => ids.map((id) => ind.find((i) => i.id === id)).find(Boolean)).filter(
    (i): i is MacroIndicator => Boolean(i),
  );

  return (
    <Card className="!p-4 sm:!p-5">
      <h2 className="text-sm font-bold text-primary sm:text-base">Entorno macro</h2>
      <p className="mt-0.5 text-[11px] text-muted">Liquidez, inflación, tipos y empleo en EE. UU.</p>

      <p className="mt-2 text-sm leading-relaxed text-secondary">{lectura(favor, contra, total)}</p>

      {/* Reparto de los indicadores: a favor, neutrales y en contra, en un tubo
          de cristal con una cámara de líquido para cada grupo. */}
      <div className="mt-3">
        <BarraReparto
          etiqueta={`${favor} a favor, ${neutral} neutrales y ${contra} en contra de ${total} indicadores`}
          tramos={[
            { clave: 'favor', valor: favor, color: '#22c55e', claro: '#86efac', oscuro: '#15803d' },
            { clave: 'neutral', valor: neutral, color: '#94a3b8', claro: '#e2e8f0', oscuro: '#475569' },
            { clave: 'contra', valor: contra, color: '#ef4444', claro: '#fca5a5', oscuro: '#991b1b' },
          ]}
        />
        <p className="mt-1 flex justify-between gap-x-3 text-[11px] font-semibold" aria-hidden="true">
          <span className="text-emerald-700 dark:text-bull">{favor} a favor</span>
          <span className="text-muted">{neutral} neutrales</span>
          <span className="text-red-700 dark:text-bear">{contra} en contra</span>
        </p>
      </div>

      {clave.length > 0 && (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {clave.map((i) => {
            const e = ESTADO[i.estado];
            return (
              <li key={i.id} className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
                <p className="truncate text-[10px] font-semibold text-muted">{NOMBRE_CORTO[i.id] ?? i.nombre}</p>
                <p className="mt-1 truncate font-mono text-base font-extrabold leading-none text-primary">{i.valor}</p>
                <p className={cx('mt-1 flex items-center gap-1 text-[10px] font-semibold', e.clase)}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: e.color }} aria-hidden="true" />
                  {e.texto}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {onOpen && (
        <a
          href="?vista=analisis&sub=macro"
          onClick={(event) => {
            event.preventDefault();
            onOpen();
          }}
          className="liquid-action mt-4 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-secondary"
        >
          Ver entorno macro
          <ArrowRight size={15} aria-hidden="true" />
        </a>
      )}
    </Card>
  );
});
