import { cx, timeAgo } from '@/lib/format';

// =============================================================================
// Etiqueta de frescura: la ÚNICA forma admitida de decirle al usuario cuánto se
// puede fiar de un número.
//
// Un punto de color y «hace X», que es lo que se lee de un vistazo. Con palabra
// solo cuando hay algo que decir:
//
//   ● En vivo        Verde, late: WebSocket abierto, cambia solo al instante.
//   ● hace 5 min     Verde: el dato está al día para el ritmo de su fuente.
//   ● Retrasado · …  Ámbar: la fuente falla o va lenta; es el último dato bueno.
//   ● No disponible  Rojo: no hay dato y no se inventa ninguno.
//
// «Hace X» es la edad del DATO, no la de nuestra última consulta: un índice que
// sale una vez al día dice «hace 1 d» aunque se acabe de pedir. Antes había seis
// etiquetas («Actualizado», «Cacheado», «Diario», «consultado hace…») y dos
// cuadros con su propia versión.
// =============================================================================

export type Freshness = 'vivo' | 'al-dia' | 'retrasado' | 'no-disponible';

const STYLES: Record<Freshness, { label: string; dot: string; text: string }> = {
  vivo: { label: 'En vivo', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  'al-dia': { label: 'Al día', dot: 'bg-emerald-500', text: 'text-muted' },
  retrasado: { label: 'Retrasado', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
  'no-disponible': { label: 'No disponible', dot: 'bg-red-500', text: 'text-red-700 dark:text-red-400' },
};

interface FreshnessTagProps {
  freshness: Freshness;
  /** Fecha REAL del dato (no de la consulta). */
  at?: string | number | Date | null;
  /** Nombre de la fuente, para el título accesible. */
  source?: string;
  className?: string;
}

export function FreshnessTag({ freshness, at, source, className }: FreshnessTagProps) {
  const style = STYLES[freshness];
  const date = at == null ? null : at instanceof Date ? at : new Date(at);
  const valid = date != null && !Number.isNaN(date.getTime());
  // «En vivo» ya implica ahora mismo: añadir «hace un momento» sobra.
  const edad = valid && (freshness === 'al-dia' || freshness === 'retrasado') ? timeAgo(date) : null;
  // Al día y con fecha, basta el punto verde: la palabra solo si no hay fecha.
  const conPalabra = freshness !== 'al-dia' || edad == null;

  return (
    <span
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap text-xs', style.text, className)}
      title={source ? `Fuente: ${source}` : undefined}
    >
      <span
        className={cx(
          'h-2 w-2 shrink-0 rounded-full',
          style.dot,
          // Capa propia (`will-change`): el parpadeo no obliga a repintar la
          // tarjeta de cristal desenfocado que lo contiene.
          freshness === 'vivo' && 'motion-safe:animate-pulse [will-change:opacity]',
        )}
        aria-hidden="true"
      />
      {conPalabra && <span className="font-semibold">{style.label}</span>}
      {edad && (
        <span className="text-muted">
          {conPalabra ? '· ' : <span className="sr-only">Dato de </span>}
          {edad}
        </span>
      )}
    </span>
  );
}

/** Traduce el estado del envelope del backend a una etiqueta de frescura. */
export function freshnessFromStatus(status: string | undefined): Freshness {
  if (status === 'live' || status === 'cached') return 'al-dia';
  if (status === 'stale') return 'retrasado';
  return 'no-disponible';
}

/** Más de tres días sin dato nuevo ya no es el ritmo de una fuente diaria. */
const TOPE_DIARIO_MS = 3 * 86_400_000;

/**
 * Para una fuente que publica una vez al día: aunque responda bien, si su último
 * dato es de hace más de tres días, va retrasada.
 */
export function freshnessDiaria(status: string | undefined, observedAt: string | null | undefined): Freshness {
  const base = freshnessFromStatus(status);
  if (base !== 'al-dia' || !observedAt) return base;
  return Date.now() - Date.parse(observedAt) > TOPE_DIARIO_MS ? 'retrasado' : base;
}
