import type { MacroIndicator } from '@/types';
import type { MacroFrequency, MacroSource } from '@/types/macro';

// =============================================================================
// Lo que comparten las tarjetas del entorno macro y su ventana de histórico.
// =============================================================================

export const FRECUENCIA: Record<MacroFrequency, string> = {
  diaria: 'Diario',
  semanal: 'Semanal',
  mensual: 'Mensual',
  trimestral: 'Trimestral',
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Fecha del dato tal como se entiende. Un dato mensual lleva fecha del día 1
 * («2026-08-01»), que leído como «1 ago» parecería la de publicación: se
 * escribe como el mes al que corresponde; un trimestral, como su trimestre.
 */
export function fechaDato(fecha: string, frecuencia: MacroFrequency): string {
  const [y, m, d] = fecha.split('-');
  if (frecuencia === 'mensual') return `${MESES[Number(m) - 1]} ${y}`;
  if (frecuencia === 'trimestral') return `T${Math.ceil(Number(m) / 3)} ${y}`;
  return `${Number(d)} ${MESES[Number(m) - 1]} ${y!.slice(2)}`;
}

/** Fecha corta del dato anterior. */
export function fechaCorta(fecha: string, frecuencia: MacroFrequency): string {
  const [y, m, d] = fecha.split('-');
  if (frecuencia === 'mensual') return `${MESES[Number(m) - 1]} ${y!.slice(2)}`;
  if (frecuencia === 'trimestral') return `T${Math.ceil(Number(m) / 3)} ${y!.slice(2)}`;
  return `${Number(d)} ${MESES[Number(m) - 1]}`;
}

/** Cómo se lee cada estado: color del punto y del texto (legible en claro y en oscuro). */
export const ESTADO: Record<MacroIndicator['estado'], { color: string; texto: string; clase: string }> = {
  positivo: { color: '#22c55e', texto: 'Favorable', clase: 'text-emerald-700 dark:text-bull' },
  negativo: { color: '#ef4444', texto: 'Desfavorable', clase: 'text-red-700 dark:text-bear' },
  neutral: { color: '#94a3b8', texto: 'Neutral', clase: 'text-muted' },
};

export const NOMBRE_FUENTE: Record<MacroSource, string> = {
  FRED: 'FRED (Reserva Federal de San Luis)',
  BLS: 'BLS (Oficina de Estadísticas Laborales de EE. UU.)',
  BEA: 'BEA (Oficina de Análisis Económico de EE. UU.)',
};

/** Líneas de referencia del gráfico de cada indicador: las que ayudan a leerlo. */
export const REFERENCIAS: Partial<Record<string, { y: number; texto: string }[]>> = {
  inflacion: [{ y: 2, texto: '2 %' }],
  'ipc-subyacente': [{ y: 2, texto: '2 %' }],
  'pce-subyacente': [{ y: 2, texto: 'Objetivo de la Fed: 2 %' }],
  ppi: [{ y: 0, texto: '0 %' }],
  liquidez: [{ y: 0, texto: '0 % · liquidez plana' }],
  nominas: [{ y: 0, texto: 'Sin creación de empleo' }],
  pib: [{ y: 0, texto: '0 %' }],
  spread: [{ y: 0, texto: 'Curva plana' }],
  actividad: [
    { y: 0, texto: 'Media histórica' },
    { y: -0.7, texto: '−0,7 · aviso de recesión' },
  ],
  manufactura: [{ y: 0, texto: 'Expansión / contracción' }],
  condiciones: [{ y: 0, texto: 'Media' }],
  vix: [
    { y: 20, texto: '20' },
    { y: 30, texto: '30 · miedo' },
  ],
};
