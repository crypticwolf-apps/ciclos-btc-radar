import type { MacroIndicator } from '../../types/index.js';
import type { MacroSeries } from '../../types/macro.js';

// Importaciones relativas con .js: lo usan también las funciones del servidor.

/**
 * Lectura de cada indicador para el contexto que importa aquí: ¿favorece o
 * perjudica a los activos de riesgo? Usa el valor Y su tendencia, porque para
 * Bitcoin pesa más hacia dónde va la liquidez que su nivel exacto.
 */
export function macroEstado(s: MacroSeries): MacroIndicator['estado'] {
  const t = s.trend;
  switch (s.id) {
    case 'liquidez':
      return s.value < 0 ? 'negativo' : t === 'baja' ? 'neutral' : 'positivo';
    case 'liquidez-fed':
      return t === 'sube' ? 'positivo' : t === 'baja' ? 'negativo' : 'neutral';
    case 'fedfunds':
      return (s.change ?? 0) < -0.05 || t === 'baja'
        ? 'positivo'
        : (s.change ?? 0) > 0.05 || t === 'sube'
          ? 'negativo'
          : 'neutral';
    case 'inflacion':
      return s.value < 3 ? 'positivo' : s.value < 4 ? 'neutral' : 'negativo';
    case 'ipc-subyacente':
      // Bajando y ya cerca del 3 %, deja hacer a la Fed; muy por encima, no.
      return s.value <= 3 || (s.value < 3.8 && t === 'baja') ? 'positivo' : s.value < 3.8 ? 'neutral' : 'negativo';
    case 'pce-subyacente':
      // El objetivo de la Fed es el 2 %.
      return s.value <= 2.6 || (s.value < 3.2 && t === 'baja') ? 'positivo' : s.value < 3.2 ? 'neutral' : 'negativo';
    case 'ppi':
      return t === 'baja' || s.value < 2 ? 'positivo' : (t === 'sube' && s.value > 3) || s.value > 5 ? 'negativo' : 'neutral';
    case 'nominas':
      // Ni destrucción de empleo (recesión) ni un mercado laboral tan caliente
      // que aleje las bajadas de tipos.
      return s.value < 0 ? 'negativo' : s.value < 50 || s.value > 250 ? 'neutral' : 'positivo';
    case 'salarios':
      return s.value < 3.5 ? 'positivo' : s.value < 4.5 ? 'neutral' : 'negativo';
    case 'pib':
      return s.value < 0 ? 'negativo' : s.value < 1 ? 'neutral' : 'positivo';
    case 'tipo-real':
    case 'dolar':
    case 'desempleo':
      // Que suban perjudica: tipo real más alto, dólar más fuerte, más paro.
      return t === 'baja' ? 'positivo' : t === 'sube' ? 'negativo' : 'neutral';
    case 'spread':
      return s.value < 0 ? 'negativo' : 'positivo';
    case 'actividad':
      return s.value > 0 ? 'positivo' : s.value < -0.7 ? 'negativo' : 'neutral';
    case 'manufactura':
      return s.value > 5 ? 'positivo' : s.value < -5 ? 'negativo' : 'neutral';
    case 'condiciones':
      return s.value < 0 ? 'positivo' : 'negativo';
    case 'high-yield':
      return t === 'sube' || s.value > 6 ? 'negativo' : s.value < 4 ? 'positivo' : 'neutral';
    case 'vix':
      return s.value < 20 ? 'positivo' : s.value > 30 ? 'negativo' : 'neutral';
    default:
      return 'neutral';
  }
}
