import type { DashboardResponse } from '../../../src/types/dashboard.js';
import type { AltseasonResponse } from '../../../src/types/altseason.js';
import type { TemperaturaHistorica } from '../../../src/lib/score/reconstruccion.js';
import { computeOpportunityScore, riesgoDe } from '../../../src/lib/score/opportunityScore.js';
import { daysSinceLastHalving, scoreSourcesFrom } from '../../../src/lib/score/sources.js';
import { phaseRule } from '../../../src/lib/cycle/phaseRule.js';
import { PHASES } from '../../../src/data/phases.js';
import { macroEstado } from '../../../src/lib/macro/estado.js';
import { cambioComparable, conHoy, type DailySnapshot } from '../../../src/lib/score/snapshot.js';
import { dec } from '../../../src/lib/numberEs.js';
import { numeroEs } from '../../../src/lib/intl.js';

// =============================================================================
// Atalaya AI: la ficha del día que lee el modelo.
//
// Los mismos datos que enseña la web, calculados con las MISMAS funciones
// (temperatura, fase, lectura macro…) y escritos ya como se leen en pantalla
// («−62,7 %», «47.072 $»). Así el modelo no recalcula nada: copia cifras que
// existen, y el servidor puede comprobar después que no ha inventado ninguna.
// Lo que no ha llegado se omite (nunca un cero).
// =============================================================================

export type Ficha = Record<string, unknown>;

const signo = (v: number) => (v > 0 ? '+' : '');
const pct = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? undefined : `${signo(v)}${dec(v, d)} %`);
const num = (v: number | null | undefined, d = 0) =>
  v == null || !Number.isFinite(v) ? undefined : numeroEs({ maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
const usd = (v: number | null | undefined) => (num(v) == null ? undefined : `${num(v)} $`);
const fecha = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)) : undefined;

const ESTADO = { positivo: 'favorable', neutral: 'neutral', negativo: 'desfavorable' } as const;

/** Quita los campos sin dato (undefined, null, listas vacías y objetos vacíos), en profundidad. */
function limpiar<T>(v: T): T {
  if (Array.isArray(v)) return v.map(limpiar).filter((x) => x !== undefined) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const c = limpiar(x);
      if (c === undefined || c === null) continue;
      if (Array.isArray(c) && c.length === 0) continue;
      if (typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length === 0) continue;
      out[k] = c;
    }
    return out as T;
  }
  return v;
}

/** Cambio de la temperatura (en puntos de riesgo) en `dias`, con los mismos bloques a los dos lados. */
function cambioTemperatura(
  t: TemperaturaHistorica | null,
  op: ReturnType<typeof computeOpportunityScore>,
  dias: number,
  ahora: Date,
): number | null {
  if (!t || t.scores.length === 0) return null;
  const t0 = Date.parse(`${t.desde}T00:00:00Z`);
  const pasado: DailySnapshot[] = t.scores.map((score, i) => {
    const day = new Date(t0 + i * 86_400_000).toISOString().slice(0, 10);
    return {
      day,
      at: `${day}T00:00:00.000Z`,
      score,
      confianza: 'media',
      cobertura: t.cobertura[i] ?? 0,
      fase: 'acumulacion',
      bloques: {},
      precio: null,
      reconstruido: true,
    };
  });
  const c = cambioComparable(conHoy(pasado, op, ahora), op.bloques, dias);
  return c == null ? null : -c;
}

export function construirFicha(
  d: DashboardResponse,
  alt: AltseasonResponse | null,
  temperatura: TemperaturaHistorica | null,
  ahora = new Date(),
): Ficha {
  const s = d.market.summary;
  const tech = d.market.indicators;
  const op = computeOpportunityScore(scoreSourcesFrom(d));
  const fase = phaseRule({
    dd: s?.fromAthPct == null ? null : Math.min(0, Number(s.fromAthPct.toFixed(1))),
    tendencia: tech?.trend ?? null,
    rsi: tech?.rsi14 ?? null,
    fearGreed: d.market.sentiment?.value ?? null,
  });
  const precio = s?.priceUsd ?? null;
  const distancia = (media: number | null | undefined) =>
    precio != null && media != null && media > 0 ? pct((precio / media - 1) * 100) : undefined;
  const macro = d.macro?.series ?? [];
  const estados = macro.map((m) => macroEstado(m));
  const liq = d.derivatives;
  const fg = d.market.sentiment;
  const fgHace7 = fg?.history && fg.history.length >= 8 ? fg.history[fg.history.length - 8]?.value : undefined;
  const halving = d.onchain.halving;
  const c7 = cambioTemperatura(temperatura, op, 7, ahora);
  const c30 = cambioTemperatura(temperatura, op, 30, ahora);
  const r = alt?.result;

  return limpiar({
    fecha: ahora.toISOString().slice(0, 10),
    precio: {
      dolares: usd(precio),
      euros: s?.priceEur != null ? `${num(s.priceEur)} €` : undefined,
      cambio24h: pct(s?.change24h),
      cambio7d: pct(s?.change7d),
      cambio30d: pct(s?.change30d),
      cambio1año: pct(s?.change1y),
      maximoHistorico: s?.ath != null ? `${usd(s.ath)} (${fecha(s.athDate)})` : undefined,
      caidaDesdeMaximo: pct(s?.fromAthPct),
      dominanciaBitcoin: d.market.global?.btcDominance != null ? `${dec(d.market.global.btcDominance, 1)} %` : undefined,
    },
    temperatura: {
      explicacion: '0 = contexto más favorable, 100 = riesgo máximo',
      riesgo: riesgoDe(op.score),
      lectura: op.etiqueta,
      confianza: op.confianza,
      cambioEn7Dias: c7 == null ? undefined : `${signo(c7)}${c7} puntos`,
      cambioEn30Dias: c30 == null ? undefined : `${signo(c30)}${c30} puntos`,
      bloques: op.bloques
        .filter((b) => b.score != null)
        .map((b) => ({ bloque: b.label, riesgo: riesgoDe(b.score!), peso: `${dec(b.effectiveWeight, 0)} %`, lectura: b.explanation })),
      queReduceElRiesgo: op.suben,
      queAumentaElRiesgo: op.bajan,
    },
    faseDelCiclo: { fase: PHASES[fase.id]?.nombre ?? fase.id, motivo: fase.motivo },
    sentimiento: fg
      ? { miedoYCodicia: fg.value, lectura: fg.classification, cambioVsAyer: fg.changeVsYesterday, haceUnaSemana: fgHace7 }
      : undefined,
    tecnico: tech
      ? {
          rsi14: tech.rsi14 != null ? dec(tech.rsi14, 1) : undefined,
          tendencia: tech.trend,
          distanciaMedia50Dias: distancia(tech.sma50),
          distanciaMedia200Dias: distancia(tech.sma200),
          distanciaMedia200Semanas: distancia(tech.sma200w),
          cruceMedias50y200: tech.cross === 'golden' ? 'alcista (cruce dorado)' : tech.cross === 'death' ? 'bajista (cruce de la muerte)' : undefined,
          volatilidad30Dias: tech.volatility30d != null ? `${dec(tech.volatility30d, 1)} %` : undefined,
          rendimiento90Dias: pct(tech.return90d),
          sueloDelCiclo: usd(tech.cycleLow),
          techoDelCiclo: usd(tech.cycleHigh),
        }
      : undefined,
    onchain: d.onchain.cycle
      ? {
          mvrv: dec(d.onchain.cycle.mvrv, 2),
          nupl: pct(d.onchain.cycle.nupl * 100),
          puell: d.onchain.cycle.puell != null ? dec(d.onchain.cycle.puell, 2) : undefined,
        }
      : undefined,
    derivados: liq
      ? {
          funding8h: liq.fundingRate != null ? pct(liq.fundingRate * 100, 4) : undefined,
          interesAbiertoCambio24h: pct(liq.openInterestChange24hPct),
          cuentasLargas: liq.longAccountPct != null ? `${dec(liq.longAccountPct, 1)} %` : undefined,
          compraVentaAgresora: liq.takerBuySellRatio != null ? dec(liq.takerBuySellRatio, 2) : undefined,
        }
      : undefined,
    liquidezStablecoins: d.liquidity
      ? { total: `${num(d.liquidity.totalUsd / 1e9)} mil M$`, cambio30Dias: pct(d.liquidity.change30dPct, 2), tendencia: d.liquidity.trend }
      : undefined,
    red: d.network.strength
      ? {
          hashrate: `${num(d.network.strength.hashrateEhs)} EH/s`,
          proximoAjusteDificultad: pct(d.network.strength.nextAdjustmentPct, 2),
        }
      : undefined,
    halving: {
      diasDesdeElUltimo: daysSinceLastHalving(d, ahora.getTime()) ?? undefined,
      diasHastaElProximo: halving?.estimatedDaysRemaining,
      fechaEstimadaDelProximo: fecha(halving?.estimatedDate),
    },
    macroEEUU: macro.length
      ? {
          aFavorDelRiesgo: estados.filter((e) => e === 'positivo').length,
          neutrales: estados.filter((e) => e === 'neutral').length,
          enContra: estados.filter((e) => e === 'negativo').length,
          indicadores: macro.map((m, i) => ({
            indicador: m.label,
            valor: `${dec(m.value, 2)} ${m.unit}`,
            dato: m.observedAt,
            tendencia: m.trend ?? undefined,
            lectura: ESTADO[estados[i]!],
          })),
        }
      : undefined,
    altseason: r
      ? {
          explicacion: '0 = domina Bitcoin, 100 = altseason fuerte',
          puntuacion: r.score ?? undefined,
          lectura: r.classification,
          fase: r.phaseLabel,
          señalesAFavor: r.signalsFor.map((x) => `${x.text} (${x.evidence})`),
          señalesEnContra: r.signalsAgainst.map((x) => `${x.text} (${x.evidence})`),
        }
      : undefined,
  });
}
