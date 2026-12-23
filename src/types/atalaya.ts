// Atalaya AI: el análisis del día que escribe un modelo de DeepSeek con los
// datos de la web (api/_lib/atalaya). Lo comparten el servidor y la app.

export interface PuntoAnalisis {
  titulo: string;
  texto: string;
}

export type TonoAnalisis = 'favorable' | 'neutral' | 'prudente';

export interface AnalisisDelDia {
  /** Día UTC del análisis (YYYY-MM-DD). */
  fecha: string;
  /** Momento en que se generó (ISO). */
  generadoEn: string;
  /** Modelo que lo escribió («deepseek-v4-pro»). */
  modelo: string;
  titular: string;
  resumen: string;
  puntos: PuntoAnalisis[];
  riesgos: string[];
  vigilar: string[];
  tono: TonoAnalisis;
  /** Tokens y coste de la llamada que lo generó. */
  uso?: { entrada: number; salida: number; costeUsd: number };
}

export interface AtalayaResponse {
  /** `false` si el servidor no tiene la clave de DeepSeek o dónde guardar el análisis. */
  configured: boolean;
  analisis: AnalisisDelDia | null;
}
