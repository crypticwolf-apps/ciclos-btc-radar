import type { AnalisisDelDia, TonoAnalisis } from '@/types/atalaya';
import { fechaEs } from '@/lib/intl';

// Lo que comparten la tarjeta de Inicio, el cuadro completo de Atalaya AI y su
// línea en la franja de escritorio.

/** El tono del día, con sus colores (variables --tc-*, como las barras líquidas). */
export interface Tono {
  texto: string;
  color: string;
  claro: string;
  oscuro: string;
}

export const TONO: Record<TonoAnalisis, Tono> = {
  prudente: { texto: 'Prudente', color: '#ff7a3d', claro: '#ffc4a3', oscuro: '#8f3508' },
  neutral: { texto: 'Neutral', color: '#fbbf24', claro: '#ffe7a8', oscuro: '#7a4d00' },
  favorable: { texto: 'Favorable', color: '#22e06b', claro: '#9cf7bf', oscuro: '#08702f' },
};

/** De más cautela a más calma, para la escala. */
export const ORDEN_TONOS: readonly TonoAnalisis[] = ['prudente', 'neutral', 'favorable'];

const MODELOS: Record<string, string> = {
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek-flash': 'DeepSeek Flash',
};

export const nombreModelo = (m: string) => MODELOS[m] ?? m;

/** «24 de diciembre». */
export const fechaAnalisis = (a: AnalisisDelDia) =>
  fechaEs({ day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${a.fecha}T12:00:00Z`));

/** «05:31», en la hora del dispositivo. */
export const horaAnalisis = (a: AnalisisDelDia) =>
  new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' }).format(new Date(a.generadoEn));

/** El tema de un punto por su título, que lo escribe el modelo y cambia cada día. */
export type TemaPunto = 'ciclo' | 'temperatura' | 'sentimiento' | 'derivados' | 'onchain' | 'macro' | 'altcoins' | 'otro';

// Por orden: en «Temperatura y sentimiento» manda la temperatura, y en «Macro y
// liquidez», el macro.
const TEMAS: readonly [TemaPunto, RegExp][] = [
  ['temperatura', /temperatura|riesgo/],
  ['derivados', /derivad|apalanca|funding/],
  ['altcoins', /alt(coin|season)|ethereum|rotacion/],
  ['macro', /macro|liquidez|fed\b|tipos/],
  ['onchain', /on-?chain|red\b|miner|valoracion/],
  ['ciclo', /precio|ciclo|fase|halving|tecnic|tendencia/],
  ['sentimiento', /sentimiento|miedo|codicia/],
];

export function temaPunto(titulo: string): TemaPunto {
  const t = titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return TEMAS.find(([, re]) => re.test(t))?.[0] ?? 'otro';
}

export interface Trozo {
  texto: string;
  cifra: boolean;
}

/**
 * Parte un texto en cifras y lo demás, para que las cifras se vean de un
 * vistazo. Cuentan las que llevan signo, decimales, miles o unidad («47.185 $»,
 * «22,9 %», «23 puntos»); un «24 horas» o una fecha, no.
 */
export function trocearCifras(texto: string): Trozo[] {
  const re =
    /[+\-−]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(\s?(?:%|\$|€|(?:mil )?M ?[$€]|EH\/s|pp(?![a-z])|puntos?(?![a-z])))?/g;
  const trozos: Trozo[] = [];
  let fin = 0;
  for (const m of texto.matchAll(re)) {
    const antes = texto[m.index - 1] ?? ' ';
    const cifra = m[0];
    // Pegada a una letra o a otra cifra («M2», «V4», «2024-25»), no es una cifra suelta.
    if (/[\p{L}\d.,/]/u.test(antes)) continue;
    if (!m[1] && !/^[+\-−]|,\d|\.\d{3}/.test(cifra)) continue;
    if (m.index > fin) trozos.push({ texto: texto.slice(fin, m.index), cifra: false });
    trozos.push({ texto: cifra, cifra: true });
    fin = m.index + cifra.length;
  }
  if (fin < texto.length) trozos.push({ texto: texto.slice(fin), cifra: false });
  return trozos;
}
