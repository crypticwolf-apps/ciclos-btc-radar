// =============================================================================
// Atalaya AI: que el análisis no invente cifras.
//
// Cada número del texto tiene que estar en la ficha del día (con un margen para
// redondeos: «47.000 $» por «47.072 $», «63 %» por «62,7 %»). Se pasan por alto
// los que no son datos: años, cuentas pequeñas («tres bloques») y periodos
// («7 días», «200 semanas»).
// =============================================================================

/** Números de un texto escrito en español («47.072», «−62,7», «0,97»). */
export function numerosDe(texto: string): number[] {
  const out: number[] = [];
  const re = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const v = Number(m[0].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

const PERIODOS = new Set([12, 14, 18, 20, 24, 30, 48, 50, 60, 90, 100, 180, 200, 365, 1400]);

const esAño = (v: number) => Number.isInteger(v) && v >= 2009 && v <= 2040;

/** Las cifras del texto que no salen en la ficha. */
export function cifrasNoVerificadas(textos: readonly string[], ficha: unknown): number[] {
  const permitidas = numerosDe(JSON.stringify(ficha));
  const dudosas: number[] = [];
  for (const v of textos.flatMap(numerosDe)) {
    if (v <= 10 || esAño(v) || PERIODOS.has(v)) continue;
    const ok = permitidas.some((p) => Math.abs(p - v) <= Math.max(0.06, Math.abs(p) * 0.006));
    if (!ok && !dudosas.includes(v)) dudosas.push(v);
  }
  return dudosas;
}
