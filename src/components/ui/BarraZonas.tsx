import { cx } from '@/lib/format';
import { varsZona, type ZonaBarra } from './zonasLiquidas';
import { posicionEnZonas, zonaEn, type ZonaValor } from '@/lib/zonas';

// =============================================================================
// Una cifra en su escala, por zonas: tramos de color, los cortes debajo y una
// esfera que marca dónde está hoy, como en el termómetro (mismos colores: del
// azul de lo más favorable al rojo del riesgo).
//
// Todas las zonas miden lo mismo aunque su rango no: en escala normal, «menos de
// 0,5» sería un hilo al lado de «de 1 a 4» y los cortes se pisarían. Dentro de
// cada una, la esfera va en proporción.
// =============================================================================

export type ZonaColor = ZonaValor & Pick<ZonaBarra, 'color' | 'claro' | 'oscuro'>;

export function BarraZonas({
  valor,
  min,
  zonas,
  formato,
}: {
  valor: number;
  /** Donde empieza la primera zona. */
  min: number;
  zonas: readonly ZonaColor[];
  /** Cómo se escriben los cortes. */
  formato: (v: number) => string;
}) {
  const activa = zonaEn(valor, zonas);
  const zona = zonas[activa]!;
  const cortes = zonas.slice(0, -1).map((z) => z.hasta);
  // Un poco hacia dentro en las puntas: la esfera entera se queda en la barra.
  const pos = Math.max(4, Math.min(96, posicionEnZonas(valor, min, zonas)));

  return (
    <div className="mt-1" style={varsZona(zona)}>
      <p className="termo-texto text-xs font-bold leading-tight">{zona.nombre}</p>
      <div
        role="img"
        aria-label={`Zonas: ${zonas.map((z, i) => (i === 0 ? `${z.nombre}, por debajo de ${formato(z.hasta)}` : `${z.nombre}, desde ${formato(zonas[i - 1]!.hasta)}`)).join('; ')}`}
      >
        <div className="relative mt-2.5">
          <div className="flex gap-[3px]">
            {zonas.map((z, i) => (
              <span
                key={z.nombre}
                className={cx('h-2 flex-1', i === 0 && 'rounded-l-full', i === zonas.length - 1 && 'rounded-r-full')}
                style={{
                  background: z.color,
                  opacity: i === activa ? 1 : 0.28,
                  boxShadow: i === activa ? `0 0 10px ${z.color}80` : undefined,
                }}
              />
            ))}
          </div>
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_2px_6px_rgba(3,8,20,0.55)]"
            style={{ left: `${pos}%`, background: 'radial-gradient(circle at 35% 30%, var(--tc-claro), var(--tc-color) 55%, var(--tc-oscuro))' }}
          />
        </div>
        <div className="relative mt-2 h-3 font-mono text-[10px] leading-none text-muted">
          {cortes.map((c, i) => (
            <span key={c} className="absolute -translate-x-1/2" style={{ left: `${((i + 1) / zonas.length) * 100}%` }}>
              {formato(c)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
