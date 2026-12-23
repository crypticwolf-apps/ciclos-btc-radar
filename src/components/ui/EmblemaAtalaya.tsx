import { useId } from 'react';
import { cx } from '@/lib/format';

// =============================================================================
// El emblema de Atalaya AI: una atalaya (torre de vigía) de noche, con su luz.
//
// La luz lleva el color del tono del día (--tc-color, de `TONO` en
// sections/atalayaComun): verde si la lectura es favorable, dorada si es
// neutral y anaranjada si es prudente. Gira despacio como la de un faro: los
// haces se estrechan y se abren y, al mirar de frente, la linterna destella.
//
// Solo se mueven `transform` y `opacity`; la animación se para fuera de pantalla
// (hooks/usePausaFuera, en la tarjeta) y con «reducir movimiento».
// =============================================================================

export function EmblemaAtalaya({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 64 64" className={cx('atalaya-emblema shrink-0', className)} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}cielo`} cx="38%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#2c5591" />
          <stop offset="48%" stopColor="#122a52" />
          <stop offset="100%" stopColor="#050c1c" />
        </radialGradient>
        <linearGradient id={`${id}aro`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe3a6" />
          <stop offset="38%" stopColor="#f59e0b" />
          <stop offset="72%" stopColor="#9a4a08" />
          <stop offset="100%" stopColor="#ffc35a" />
        </linearGradient>
        <linearGradient id={`${id}piedra`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffe9c4" />
          <stop offset="42%" stopColor="#f0b35c" />
          <stop offset="100%" stopColor="#8a4a14" />
        </linearGradient>
        <linearGradient id={`${id}hazD`} gradientUnits="userSpaceOnUse" x1="32" y1="0" x2="64" y2="0">
          <stop offset="0%" stopColor="var(--tc-claro)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--tc-color)" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={`${id}hazI`} gradientUnits="userSpaceOnUse" x1="32" y1="0" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--tc-claro)" stopOpacity="0.5" />
          <stop offset="100%" stopColor="var(--tc-color)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}halo`}>
          <stop offset="0%" stopColor="var(--tc-claro)" stopOpacity="0.95" />
          <stop offset="45%" stopColor="var(--tc-color)" stopOpacity="0.4" />
          <stop offset="100%" stopColor="var(--tc-color)" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}esfera`}>
          <circle cx="32" cy="32" r="29" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${id}esfera)`}>
        <rect width="64" height="64" fill={`url(#${id}cielo)`} />
        <g fill="#dbe8ff">
          <circle cx="14" cy="34" r="0.8" opacity="0.7" />
          <circle cx="50" cy="38" r="0.9" opacity="0.75" />
          <circle cx="45" cy="9" r="0.7" opacity="0.6" />
          <circle cx="20" cy="43" r="0.6" opacity="0.5" />
        </g>

        {/* Los dos haces: giran juntos alrededor de la linterna. */}
        <g className="atalaya-luz">
          <path d="M32 19.5 L68 7 V32 Z" fill={`url(#${id}hazD)`} />
          <path d="M32 19.5 L-4 7 V32 Z" fill={`url(#${id}hazI)`} />
        </g>

        {/* La loma y la torre, con la luz de la luna por la izquierda. */}
        <path d="M-2 56 Q14 47 32 49 T66 54 V66 H-2 Z" fill="#071327" />
        <path d="M27.4 27 H36.6 L39.4 53 H24.6 Z" fill={`url(#${id}piedra)`} />
        <path d="M24.6 24 h2.6 v-1.8 h2.4 v1.8 h4.8 v-1.8 h2.4 v1.8 h2.6 v3.4 h-14.8 Z" fill={`url(#${id}piedra)`} />
        <path d="M30.7 39.5 v-3.2 a1.3 1.3 0 0 1 2.6 0 v3.2 Z" fill="#2a1505" />

        {/* La linterna, su tejado y el destello al mirar de frente. */}
        <rect x="28.8" y="15.8" width="6.4" height="7.2" rx="1.2" fill="var(--tc-claro)" />
        <path d="M27.2 16.2 L32 10.6 L36.8 16.2 Z" fill={`url(#${id}piedra)`} />
        <circle cx="32" cy="19.5" r="9" fill={`url(#${id}halo)`} opacity="0.65" />
        <circle className="atalaya-destello" cx="32" cy="19.5" r="16" fill={`url(#${id}halo)`} />
      </g>

      {/* El cristal: aro dorado con relieve y brillo arriba. */}
      <circle cx="32" cy="32" r="29.6" fill="none" stroke={`url(#${id}aro)`} strokeWidth="2.6" />
      <path d="M11.5 22 A23 23 0 0 1 34 7.6" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
