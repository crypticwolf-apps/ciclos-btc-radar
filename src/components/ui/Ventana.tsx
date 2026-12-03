import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// =============================================================================
// Ventana encima de la pantalla (diálogo): en el móvil sale desde abajo y ocupa
// el ancho; en escritorio, centrada. Se cierra con la X, con Esc o tocando
// fuera; mientras está abierta el foco no se escapa a lo de detrás, lo de
// detrás no se desplaza, y al cerrar el foco vuelve a donde estaba.
// =============================================================================

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Ventana({
  titulo,
  subtitulo,
  onCerrar,
  children,
}: {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    const volver = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();

    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cerrar.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const enfocables = [...panel.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((el) => el.offsetParent !== null);
      if (enfocables.length === 0) return;
      const primero = enfocables[0]!;
      const ultimo = enfocables[enfocables.length - 1]!;
      const actual = document.activeElement;
      if (e.shiftKey && (actual === primero || actual === panel.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && actual === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener('keydown', alTeclear);

    const html = document.documentElement;
    const antes = html.style.overflow;
    html.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', alTeclear);
      html.style.overflow = antes;
      volver?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
      <div className="panel-fondo absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onCerrar} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ventana-titulo"
        tabIndex={-1}
        className="ventana-panel relative flex max-h-[90dvh] w-full flex-col rounded-t-3xl outline-none sm:max-w-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 id="ventana-titulo" className="text-lg font-black leading-tight text-primary">
              {titulo}
            </h2>
            {subtitulo && <div className="mt-0.5 text-xs text-muted">{subtitulo}</div>}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            title="Cerrar (Esc)"
            className="liquid-action inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-secondary"
          >
            <X size={18} />
          </button>
        </div>
        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-orange-400 to-transparent opacity-80" aria-hidden="true" />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
