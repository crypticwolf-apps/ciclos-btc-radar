// Lecturas de la red Bitcoin que se enseñan en la tarjeta «Red Bitcoin».

/**
 * Cuánto cuesta de verdad entrar en el próximo bloque. Una cola larga de
 * transacciones a 1 sat/vB no es congestión: quien paga 2 sat/vB entra ya. Por
 * eso manda la comisión rápida; sin ella, el tamaño de la cola.
 */
export function congestionDe(
  bloquesEnCola: number | null,
  comisionRapida: number | null,
): { label: string; tone: string } | null {
  if (comisionRapida != null) {
    if (comisionRapida <= 5) {
      return bloquesEnCola != null && bloquesEnCola > 3
        ? { label: 'Cola barata, sin presión', tone: 'text-bull' }
        : { label: 'Despejada', tone: 'text-bull' };
    }
    if (comisionRapida <= 30) return { label: 'Con cola', tone: 'text-btc' };
    return { label: 'Congestionada', tone: 'text-bear' };
  }
  if (bloquesEnCola == null) return null;
  if (bloquesEnCola <= 3) return { label: 'Despejada', tone: 'text-bull' };
  if (bloquesEnCola <= 20) return { label: 'Con cola', tone: 'text-btc' };
  return { label: 'Congestionada', tone: 'text-bear' };
}
