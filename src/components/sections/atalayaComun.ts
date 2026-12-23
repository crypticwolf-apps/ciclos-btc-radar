import type { AnalisisDelDia, TonoAnalisis } from '@/types/atalaya';
import { fechaEs } from '@/lib/intl';

// Lo que comparten la tarjeta de Inicio y el cuadro completo de Atalaya AI.

export const TONO: Record<TonoAnalisis, { texto: string; clase: string }> = {
  favorable: { texto: 'Favorable', clase: 'border-bull/40 bg-bull/10 text-emerald-700 dark:text-bull' },
  neutral: { texto: 'Neutral', clase: 'border-white/20 bg-white/5 text-secondary' },
  prudente: { texto: 'Prudente', clase: 'border-btc/40 bg-btc/10 text-amber-700 dark:text-btc' },
};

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
