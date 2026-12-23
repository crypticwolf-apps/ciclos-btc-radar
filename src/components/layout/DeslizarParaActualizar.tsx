import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { cx } from '@/lib/format';

// =============================================================================
// Móvil: deslizar hacia abajo desde arriba del todo para actualizar los datos.
//
// Al soltar pasado el umbral se vuelven a pedir todas las consultas que hay en
// pantalla (el panel, el Altseason, los históricos…), sin recargar la página: lo
// ya dibujado se queda mientras llegan los datos nuevos. El tirón del navegador
// (que en Chrome recarga la página entera) se apaga en index.css con
// `overscroll-behavior-y`, y este lo sustituye.
//
// Los gestos se escuchan sin bloquear el desplazamiento (oyentes pasivos): solo
// cuentan si la página ya está arriba del todo y el dedo baja en vertical, fuera
// de una ventana abierta. En escritorio no se monta.
// =============================================================================

/** Lo que hay que tirar (en px, ya con la resistencia) para actualizar. */
const UMBRAL = 64;
/** Hasta dónde baja el indicador como mucho. */
const MAX = 104;
/** Resistencia: el indicador baja la mitad de lo que baja el dedo. */
const RESISTENCIA = 0.5;
/** El giro se ve al menos esto, aunque los datos lleguen antes. */
const MIN_MS = 700;
/** Y como mucho esto, aunque alguna fuente tarde más (sus datos llegan igual). */
const MAX_MS = 8000;

export function DeslizarParaActualizar() {
  const queryClient = useQueryClient();
  const [tiron, setTiron] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const actualizandoRef = useRef(false);
  const gesto = useRef<{ x0: number; y0: number; activo: boolean; dist: number } | null>(null);

  useEffect(() => {
    const actualizar = () => {
      actualizandoRef.current = true;
      setActualizando(true);
      const t0 = Date.now();
      const tope = new Promise((resolver) => window.setTimeout(resolver, MAX_MS));
      void Promise.race([queryClient.refetchQueries({ type: 'active' }), tope]).finally(() => {
        window.setTimeout(
          () => {
            actualizandoRef.current = false;
            setActualizando(false);
          },
          Math.max(0, MIN_MS - (Date.now() - t0)),
        );
      });
    };

    const inicio = (e: TouchEvent) => {
      gesto.current = null;
      if (actualizandoRef.current || e.touches.length !== 1 || window.scrollY > 0) return;
      // Ni dentro de una ventana o del panel abiertos, ni en un campo de texto.
      if (document.querySelector('[aria-modal="true"]')) return;
      if ((e.target as Element | null)?.closest?.('input, textarea, select')) return;
      const t = e.touches[0]!;
      gesto.current = { x0: t.clientX, y0: t.clientY, activo: false, dist: 0 };
    };

    const mover = (e: TouchEvent) => {
      const g = gesto.current;
      if (!g) return;
      const t = e.touches[0]!;
      const dx = t.clientX - g.x0;
      const dy = t.clientY - g.y0;
      if (!g.activo) {
        // Hacia arriba o de lado (un gráfico, un carrusel): no es un tirón.
        if (dy < -4 || Math.abs(dx) > 12) {
          gesto.current = null;
          return;
        }
        if (dy < 10 || Math.abs(dx) > dy || window.scrollY > 0) return;
        g.activo = true;
        setArrastrando(true);
      }
      g.dist = Math.max(0, Math.min(MAX, (dy - 10) * RESISTENCIA));
      setTiron(g.dist);
    };

    const fin = (cancelado: boolean) => {
      const g = gesto.current;
      gesto.current = null;
      if (!g?.activo) return;
      setArrastrando(false);
      setTiron(0);
      if (!cancelado && g.dist >= UMBRAL) actualizar();
    };
    const soltar = () => fin(false);
    const cancelar = () => fin(true);

    window.addEventListener('touchstart', inicio, { passive: true });
    window.addEventListener('touchmove', mover, { passive: true });
    window.addEventListener('touchend', soltar, { passive: true });
    window.addEventListener('touchcancel', cancelar, { passive: true });
    return () => {
      window.removeEventListener('touchstart', inicio);
      window.removeEventListener('touchmove', mover);
      window.removeEventListener('touchend', soltar);
      window.removeEventListener('touchcancel', cancelar);
    };
  }, [queryClient]);

  const listo = tiron >= UMBRAL;
  // Sale de debajo de la cabecera (no encima de sus botones), baja con el dedo
  // y, al actualizar, se queda a la vista girando.
  const bajada = actualizando ? UMBRAL : tiron;
  const visible = actualizando || tiron > 0;
  const avance = Math.min(1, bajada / UMBRAL);

  return (
    <>
      <div
        data-deslizar
        aria-hidden="true"
        className={cx(
          'pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center lg:hidden',
          !arrastrando && 'transition-[transform,opacity] duration-200 ease-out',
        )}
        style={{
          // La cabecera del móvil mide unos 62 px y no es fija: arriba del todo,
          // el indicador sale justo por debajo de ella.
          transform: `translateY(calc(env(safe-area-inset-top) + ${46 + bajada * 0.45}px)) scale(${0.6 + 0.4 * avance})`,
          opacity: visible ? 0.3 + 0.7 * avance : 0,
        }}
      >
        <span className="glass flex h-10 w-10 items-center justify-center rounded-full shadow-lg">
          <RefreshCw
            size={18}
            strokeWidth={2.5}
            className={cx(listo || actualizando ? 'text-btc' : 'text-secondary', actualizando && 'motion-safe:animate-spin')}
            style={actualizando ? undefined : { transform: `rotate(${tiron * 3.4}deg)` }}
          />
        </span>
      </div>
      <p className="sr-only" aria-live="polite">
        {actualizando ? 'Actualizando los datos…' : ''}
      </p>
    </>
  );
}
