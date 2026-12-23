import type { ReactNode } from 'react';
import { varsZona } from '@/components/ui/zonasLiquidas';
import { usePausaFuera } from '@/hooks/usePausaFuera';
import { cx } from '@/lib/format';
import type { TonoAnalisis } from '@/types/atalaya';
import { TONO, trocearCifras } from './atalayaComun';

// Piezas de las tarjetas de Atalaya AI (Inicio, el cuadro completo y la franja
// de escritorio), con los estilos `atalaya*` de index.css.

/** El color del tono para todo lo de dentro, y las animaciones quietas fuera de pantalla. */
export function MarcoAtalaya({ tono, children }: { tono: TonoAnalisis; children: ReactNode }) {
  const pausa = usePausaFuera<HTMLDivElement>();
  return (
    <div ref={pausa} style={varsZona(TONO[tono])}>
      {children}
    </div>
  );
}

/** «Atalaya AI», con el AI en el naranja de la marca, como «Ciclos Crypto». */
export function NombreAtalaya() {
  return (
    <span>
      <span className="text-primary">Atalaya </span>
      <span className="bg-gradient-to-r from-amber-500 via-orange-500 to-orange-600 bg-clip-text text-transparent dark:from-amber-300 dark:via-orange-400 dark:to-orange-600">
        AI
      </span>
    </span>
  );
}

/** El tono del día en una etiqueta con relieve, como la del Altseason o la temperatura. */
export function EtiquetaTono({ tono, className }: { tono: TonoAnalisis; className?: string }) {
  return (
    <span className={cx('termo-etiqueta inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-bold', className)}>
      {TONO[tono].texto}
    </span>
  );
}

/** Un texto del análisis con sus cifras destacadas (y sin partirse entre dos líneas). */
export function ConCifras({ texto, className = 'font-semibold text-primary' }: { texto: string; className?: string }) {
  return (
    <>
      {trocearCifras(texto).map((t, i) =>
        t.cifra ? (
          <strong key={i} className={cx('whitespace-nowrap tabular-nums', className)}>
            {t.texto}
          </strong>
        ) : (
          t.texto
        ),
      )}
    </>
  );
}
