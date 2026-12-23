// Dónde cae un valor en una escala partida en zonas (ui/BarraZonas).

export interface ZonaValor {
  nombre: string;
  /** Donde acaba la zona; el corte ya es de la siguiente. En la última, donde acaba la barra. */
  hasta: number;
}

/** Índice de la zona de un valor; por encima de la última, la última. */
export function zonaEn(valor: number, zonas: readonly ZonaValor[]): number {
  const i = zonas.findIndex((z) => valor < z.hasta);
  return i >= 0 ? i : zonas.length - 1;
}

/** Posición 0-100 con todas las zonas igual de anchas y, dentro de la suya, en proporción. */
export function posicionEnZonas(valor: number, min: number, zonas: readonly ZonaValor[]): number {
  const i = zonaEn(valor, zonas);
  const desde = i === 0 ? min : zonas[i - 1]!.hasta;
  const dentro = (valor - desde) / (zonas[i]!.hasta - desde);
  return ((i + Math.max(0, Math.min(1, dentro))) / zonas.length) * 100;
}
