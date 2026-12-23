import { describe, expect, it } from 'vitest';
import { temaPunto, trocearCifras } from './atalayaComun';

const cifras = (t: string) => trocearCifras(t).filter((x) => x.cifra).map((x) => x.texto);

describe('trocearCifras', () => {
  it('separa las cifras con su signo y su unidad', () => {
    expect(cifras('Bitcoin cotiza a 47.185 $, con un +1,6 % en 24 horas y cae un -22,9 % en el mes.')).toEqual([
      '47.185 $',
      '+1,6 %',
      '-22,9 %',
    ]);
    expect(cifras('stablecoins en 280 mil M$ y hashrate 855 EH/s; marca 23 puntos')).toEqual(['280 mil M$', '855 EH/s', '23 puntos']);
  });

  it('no toma por cifras las fechas, los plazos ni los nombres', () => {
    expect(cifras('El máximo (6 oct 2025), la media de 200 días, M2 y V4 en 24 h.')).toEqual([]);
  });

  it('el texto entero no cambia', () => {
    const t = 'A -62,6 % del máximo de 126.080 $: MVRV 0,97 y ETH/BTC +14,7 %.';
    expect(trocearCifras(t).map((x) => x.texto).join('')).toBe(t);
    expect(trocearCifras('Sin cifras.')).toEqual([{ texto: 'Sin cifras.', cifra: false }]);
  });
});

describe('temaPunto', () => {
  it('reconoce los temas aunque el título cambie', () => {
    expect(
      ['Precio y ciclo', 'Temperatura y sentimiento', 'Derivados y apalancamiento', 'On-chain y red', 'Macro y liquidez', 'Altcoins', 'Miedo extremo', 'Otra cosa'].map(temaPunto),
    ).toEqual(['ciclo', 'temperatura', 'derivados', 'onchain', 'macro', 'altcoins', 'sentimiento', 'otro']);
  });
});
