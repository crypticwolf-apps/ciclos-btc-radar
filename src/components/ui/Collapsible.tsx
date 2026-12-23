import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from './Card';
import { InfoTooltip } from './InfoTooltip';
import { cx } from '@/lib/format';
import { collapsiblePreference, subscribeCollapsibles } from '@/lib/collapseAll';

// =============================================================================
// Tarjeta plegable: la forma ÚNICA de tener un cuadro que se abre y se cierra.
//
// Antes cada sección se montaba su propio `<details>` con su cabecera y su
// flecha, y quedaban cuatro variantes ligeramente distintas. Esta reúne el
// patrón: cabecera pulsable con título, subtítulo, ayuda opcional y un hueco a
// la derecha para lo que tenga que verse SIN abrir (la etiqueta de frescura,
// normalmente), más la flecha que gira.
//
// Detalles que importan:
//   · es un `<details>` nativo, así que funciona sin JavaScript, se puede
//     recorrer con el teclado y el buscador del navegador encuentra el texto
//     de dentro aunque esté cerrado;
//   · la cabecera mide 56 px de alto mínimo, el objetivo táctil cómodo;
//   · se apunta al avisador de `collapseAll`, que es lo que permite al botón de
//     la barra superior plegarlas o desplegarlas todas de una vez;
//   · el estado vive en el componente para poder animar la flecha, pero el
//     abierto/cerrado real lo gobierna el propio elemento.
// =============================================================================

/**
 * Escritorio: los cuadros van siempre desplegados y fijos, sin plegarse (la hoja
 * única y el panel de Ajustes lo activan). En el móvil se siguen plegando.
 */
const Fijas = createContext(false);

export function TarjetasFijas({ children }: { children: ReactNode }) {
  return <Fijas.Provider value>{children}</Fijas.Provider>;
}

/** ¿Los cuadros de aquí dentro van fijos, sin plegarse? */
export function useTarjetasFijas() {
  return useContext(Fijas);
}

/**
 * Título de un apartado dentro de un cuadro, un nivel por debajo de él: en
 * escritorio el cuadro es un h3 (bajo el h2 de su zona) y el apartado un h4; en
 * el móvil la cabecera plegable no es un título y el apartado va bajo el h2
 * (oculto) de la pestaña, así que es un h3. Sin saltos de nivel en ninguno.
 */
export function SubTitulo({ className, children }: { className?: string; children: ReactNode }) {
  const Etiqueta = useTarjetasFijas() ? 'h4' : 'h3';
  return <Etiqueta className={className}>{children}</Etiqueta>;
}

interface CollapsibleCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Texto del icono de ayuda, junto al título. */
  info?: string;
  /** Contenido visible con la tarjeta cerrada (frescura, contadores…). */
  badge?: ReactNode;
  /** El `badge` solo con la tarjeta plegada: abierta, su contenido ya lo enseña. */
  badgeSoloCerrada?: boolean;
  /**
   * Una cifra corta (cuántos hay dentro). En el móvil va al lado del título, no
   * suelta en una línea debajo; en escritorio, a la derecha, como el `badge`.
   */
  contador?: ReactNode;
  /** Icono a la izquierda del título. */
  icon?: ReactNode;
  /** Un emblema grande a la izquierda de la cabecera, del alto del título y el subtítulo juntos. */
  emblema?: ReactNode;
  children: ReactNode;
  /** Abierta de inicio (lo normal: nadie tiene que abrir para ver sus datos). */
  defaultOpen?: boolean;
  /** Color del título; por defecto el naranja de la marca. */
  titleClassName?: string;
  className?: string;
  /** Para enlazar a la tarjeta desde otra pestaña (navegación con ancla). */
  id?: string;
  /**
   * Se pliega también en escritorio, donde los cuadros van fijos: solo para
   * textos largos de consulta (Información, en Ajustes), no para datos.
   */
  plegableEnEscritorio?: boolean;
}

export function CollapsibleCard({
  title,
  subtitle,
  info,
  badge,
  badgeSoloCerrada,
  contador,
  icon,
  emblema,
  children,
  defaultOpen = true,
  titleClassName = 'text-btc',
  className,
  id,
  plegableEnEscritorio = false,
}: CollapsibleCardProps) {
  // Se fija al montar y no cambia: si React reescribiera este atributo en cada
  // repintado, pisaría lo que el usuario acabara de abrir a mano.
  const [initialOpen] = useState(() => collapsiblePreference() ?? defaultOpen);
  const [open, setOpen] = useState(initialOpen);
  const bodyId = useId();
  const infoId = useId();
  const detailsRef = useRef<HTMLDetailsElement>(null);

  // Cambiar el atributo dispara el evento `toggle` del propio <details>, así
  // que la flecha se entera sola: no hace falta tocar aquí el estado.
  const verBadge = badge != null && (!badgeSoloCerrada || !open);
  const fija = useTarjetasFijas() && !plegableEnEscritorio;

  useEffect(() => {
    if (fija) return;
    return subscribeCollapsibles((next) => {
      if (detailsRef.current) detailsRef.current.open = next;
    });
  }, [fija]);

  // Fija (escritorio): la misma tarjeta, siempre abierta y sin flecha.
  if (fija) {
    return (
      <Card id={id} className={cx('!p-0 overflow-hidden', id && 'scroll-mt-3 lg:scroll-mt-20', className)}>
        <div className="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-5">
          {emblema}
          <span className="min-w-0 flex-1">
            <h3 data-titulo className={cx('flex items-center gap-1.5 text-base font-bold sm:text-lg', titleClassName)}>
              {icon}
              {title}
              {info && <InfoTooltip text={info} />}
            </h3>
            {subtitle && <span className="mt-0.5 block text-xs leading-tight text-muted sm:text-sm">{subtitle}</span>}
          </span>
          {badge != null && !badgeSoloCerrada && <span className="shrink-0">{badge}</span>}
          {contador != null && <span className="shrink-0">{contador}</span>}
        </div>
        <div className="border-t border-white/10 px-4 py-4 sm:px-5 sm:pb-5">{children}</div>
      </Card>
    );
  }

  return (
    <Card id={id} className={cx('!p-0 overflow-hidden', id && 'scroll-mt-3 lg:scroll-mt-20', className)}>
      <details ref={detailsRef} open={initialOpen} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary
          className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 marker:hidden sm:px-5"
          aria-controls={bodyId}
          aria-describedby={info ? infoId : undefined}
        >
          {emblema}
          <span className="min-w-0 flex-1">
            <span
              data-titulo
              className={cx(
                'flex items-center gap-1.5 text-base font-bold sm:text-lg',
                titleClassName,
              )}
            >
              {icon}
              {title}
              {contador}
              {info && <InfoTooltip text={info} soloPuntero />}
            </span>
            {subtitle && (
              <span className="mt-0.5 block text-xs leading-tight text-muted sm:text-sm">
                {subtitle}
              </span>
            )}
            {/* En móvil la etiqueta baja de línea: compitiendo con el título en
                la misma fila, lo partía en dos («Presión del / mercado»). */}
            {verBadge && <span className="mt-1.5 block sm:hidden">{badge}</span>}
          </span>
          {verBadge && <span className="hidden shrink-0 sm:block">{badge}</span>}
          <ChevronDown
            size={20}
            aria-hidden="true"
            className={cx(
              'shrink-0 text-btc transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </summary>
        {/* La ayuda, para el lector de pantalla: la lee al llegar a la cabecera. */}
        {info && (
          <span id={infoId} hidden>
            {info}
          </span>
        )}
        <div id={bodyId} className="border-t border-white/10 px-4 py-4 sm:px-5 sm:pb-5">
          {children}
        </div>
      </details>
    </Card>
  );
}
