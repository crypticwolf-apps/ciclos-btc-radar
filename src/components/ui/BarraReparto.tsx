import { useId } from 'react';
import { usePausaFuera } from '@/hooks/usePausaFuera';

// =============================================================================
// Barra de reparto líquida: un tubo de cristal con varias cámaras de líquido,
// una por grupo, cada una tan ancha como su parte del total (en el entorno
// macro: indicadores a favor, neutrales y en contra).
//
// El mismo vidrio que la barra líquida (ui/BarraLiquida): tubo con relieve,
// sombra sobre la tarjeta, reflejos y un líquido con volumen (claro arriba,
// oscuro abajo) que brilla un poco. Las cámaras se llenan una tras otra, de
// izquierda a derecha; luego una onda fluye por la superficie, suben burbujas y
// la cifra de cada grupo flota dentro de su cámara.
//
// La onda, las burbujas y las cifras van en una capa aparte: moverlas dentro
// del dibujo obligaba a repintar en cada fotograma el líquido con su brillo.
// Todo se para fuera de pantalla (usePausaFuera) y con «reducir movimiento».
// =============================================================================

export interface TramoReparto {
  clave: string;
  valor: number;
  /** Color del líquido, su tono de arriba (claro) y el de abajo (oscuro). */
  color: string;
  claro: string;
  oscuro: string;
}

// Geometría (viewBox 360 × 54): el tubo y, dentro, el canal del líquido.
const TUBO = { x: 4, y: 7, w: 352, h: 34 };
const CANAL = { x: 11, y: 13, w: 338, h: 22 };
const CY = CANAL.y + CANAL.h / 2;
/** Cuánto tarda en llenarse cada cámara y cuánto espera la siguiente. */
const LLENADO_S = 0.75;
const ESCALON_S = 0.32;

export function BarraReparto({ tramos, etiqueta }: { tramos: readonly TramoReparto[]; etiqueta: string }) {
  const id = useId().replace(/:/g, '');
  const pausaFuera = usePausaFuera<HTMLDivElement>();
  const total = tramos.reduce((s, t) => s + Math.max(0, t.valor), 0);

  // Cada cámara, con su sitio en el canal. Las vacías no ocupan nada.
  let x = CANAL.x;
  const camaras = tramos
    .filter((t) => t.valor > 0 && total > 0)
    .map((t, i) => {
      const w = (t.valor / total) * CANAL.w;
      const c = { ...t, x, w, i };
      x += w;
      return c;
    });
  const llenoEn = LLENADO_S + ESCALON_S * Math.max(0, camaras.length - 1);

  return (
    <div ref={pausaFuera} className="relative" role="img" aria-label={etiqueta}>
      <svg viewBox="0 0 360 54" className="block h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          {camaras.map((c) => (
            <linearGradient key={c.clave} id={`${id}l${c.i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.claro} />
              <stop offset="45%" stopColor={c.color} />
              <stop offset="100%" stopColor={c.oscuro} />
            </linearGradient>
          ))}
          <linearGradient id={`${id}vol`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="28%" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="70%" stopColor="#000" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id={`${id}vidrio`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.38" />
            <stop offset="42%" stopColor="#fff" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0.2" />
          </linearGradient>
          {/* Filtros en coordenadas del dibujo, como en la barra líquida. */}
          <filter id={`${id}brillo`} filterUnits="userSpaceOnUse" x="-20" y="-20" width="400" height="100">
            <feGaussianBlur stdDeviation="3.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id={`${id}sombra`} filterUnits="userSpaceOnUse" x="-20" y="-20" width="400" height="100">
            <feGaussianBlur stdDeviation="3.5" />
          </filter>
          <clipPath id={`${id}canal`}>
            <rect x={CANAL.x} y={CANAL.y} width={CANAL.w} height={CANAL.h} rx={CANAL.h / 2} />
          </clipPath>
        </defs>

        {/* Sombra sobre la tarjeta */}
        <ellipse cx="180" cy={TUBO.y + TUBO.h + 5} rx="166" ry="4.5" fill="var(--termo-sombra)" filter={`url(#${id}sombra)`} />

        {/* Tubo de vidrio */}
        <rect
          x={TUBO.x}
          y={TUBO.y}
          width={TUBO.w}
          height={TUBO.h}
          rx={TUBO.h / 2}
          fill="var(--termo-vidrio)"
          stroke="var(--termo-vidrio-borde)"
          strokeWidth="1.2"
        />
        {/* Fondo del canal, hundido: más oscuro arriba, donde el vidrio hace sombra */}
        <rect x={CANAL.x} y={CANAL.y} width={CANAL.w} height={CANAL.h} rx={CANAL.h / 2} fill="#000" opacity="0.14" />

        {/* El líquido de cada cámara, con su brillo y su volumen */}
        <g clipPath={`url(#${id}canal)`}>
          <g filter={`url(#${id}brillo)`}>
            {camaras.map((c) => (
              <rect
                key={c.clave}
                className="termo-liquido"
                style={{ animationDuration: `${LLENADO_S}s`, animationDelay: `${c.i * ESCALON_S}s` }}
                x={c.x}
                y={CANAL.y}
                width={c.w}
                height={CANAL.h}
                fill={`url(#${id}l${c.i})`}
              />
            ))}
          </g>
          {camaras.map((c) => (
            <rect
              key={c.clave}
              className="termo-liquido"
              style={{ animationDuration: `${LLENADO_S}s`, animationDelay: `${c.i * ESCALON_S}s` }}
              x={c.x}
              y={CANAL.y}
              width={c.w}
              height={CANAL.h}
              fill={`url(#${id}vol)`}
            />
          ))}
          {/* Tabiques de vidrio entre cámaras, con su menisco a cada lado */}
          {camaras.slice(1).map((c) => (
            <g key={c.clave} className="termo-menisco" style={{ animationDelay: `${c.i * ESCALON_S + LLENADO_S * 0.6}s` }}>
              <ellipse cx={c.x} cy={CY} rx="3" ry={CANAL.h / 2} fill="#fff" opacity="0.16" />
              <line x1={c.x} x2={c.x} y1={CANAL.y} y2={CANAL.y + CANAL.h} stroke="#fff" strokeOpacity="0.6" strokeWidth="1.3" />
            </g>
          ))}
        </g>

        {/* Reflejos del vidrio: el general, la franja de luz de arriba y un destello abajo */}
        <rect x={TUBO.x} y={TUBO.y} width={TUBO.w} height={TUBO.h} rx={TUBO.h / 2} fill={`url(#${id}vidrio)`} />
        <rect x="30" y={TUBO.y + 3.5} width="300" height="3" rx="1.5" fill="#fff" opacity="0.55" />
        <rect x="250" y={TUBO.y + TUBO.h - 5} width="70" height="1.6" rx="0.8" fill="#fff" opacity="0.3" />
      </svg>

      {/* Onda, burbujas y cifras: aparecen cuando el líquido ya está dentro. */}
      {camaras.length > 0 && (
        <svg
          viewBox="0 0 360 54"
          className="termo-menisco pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          style={{ animationDelay: `${llenoEn}s` }}
          aria-hidden="true"
        >
          <defs>
            <pattern id={`${id}ola`} x="0" y={CANAL.y} width="40" height={CANAL.h} patternUnits="userSpaceOnUse">
              <path d="M0 5 Q10 2 20 5 T40 5 L40 7.4 Q30 10.4 20 7.4 Q10 4.4 0 7.4 Z" fill="#fff" opacity="0.32" />
            </pattern>
            <clipPath id={`${id}ocanal`}>
              <rect x={CANAL.x} y={CANAL.y} width={CANAL.w} height={CANAL.h} rx={CANAL.h / 2} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}ocanal)`}>
            <rect className="alt-ola" x="-30" y={CANAL.y} width="420" height={CANAL.h} fill={`url(#${id}ola)`} />
            {camaras.map((c) =>
              [0.28, 0.72].map((f, k) => (
                <circle
                  key={`${c.clave}${k}`}
                  className="termo-burbuja"
                  style={{ animationDelay: `${(c.i * 0.7 + k * 1.3) % 2.8}s` }}
                  cx={c.x + c.w * f}
                  cy={CANAL.y + CANAL.h - 3}
                  r={k ? 1 : 1.4}
                  fill="#fff"
                  opacity="0.55"
                />
              )),
            )}
          </g>
          {/* La cifra de cada grupo, dentro de su cámara (si cabe) */}
          {camaras
            .filter((c) => c.w >= 20)
            .map((c) => (
              <text
                key={c.clave}
                x={c.x + c.w / 2}
                y={CY + 4.3}
                textAnchor="middle"
                fontSize="12.5"
                fontWeight="800"
                fill="#fff"
                stroke="rgba(0,0,0,0.35)"
                strokeWidth="2.4"
                paintOrder="stroke"
                className="font-mono"
              >
                {c.valor}
              </text>
            ))}
        </svg>
      )}
    </div>
  );
}
