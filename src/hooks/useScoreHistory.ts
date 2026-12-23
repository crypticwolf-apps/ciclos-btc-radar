import { useEnvelopeQuery } from './useEnvelopeQuery';
import type { DailySnapshot } from '@/lib/score/snapshot';
import type { TemperaturaHistorica } from '@/lib/score/reconstruccion';
import { PHASE_FROM_CODE } from '@/lib/cycle/phaseRule';

/** Fase de cada día desde 2018, compacta: una letra y un cierre por día. */
export interface PhaseHistory {
  /** Primer día (YYYY-MM-DD); los siguientes van seguidos. */
  desde: string;
  /** Una letra por día (PHASE_CODE en lib/cycle/phaseRule). */
  fases: string;
  /** Cierre de BTC de cada día, en dólares. */
  precios: number[];
  source: string;
}

export interface ScoreHistoryResponse {
  /** `false` si el servidor no tiene dónde guardar el score diario (sin Upstash). */
  configured: boolean;
  days: DailySnapshot[];
  /** Ausente en respuestas anteriores o si falla la reconstrucción. */
  fases?: PhaseHistory | null;
  /** La temperatura de los dos últimos años, reconstruida día a día; ausente si falla. */
  temperatura?: TemperaturaHistorica | null;
}

const DAY = 86_400_000;

/** ¿Hay evolución de la temperatura que enseñar (guardada o reconstruida)? */
export function hayTemperatura(res: ScoreHistoryResponse | null | undefined): boolean {
  return Boolean(res && (res.temperatura?.scores.length || (res.configured && res.days.length)));
}

/**
 * Los días de la temperatura: los reconstruidos y, encima, los guardados con
 * los siete bloques si el servidor tiene dónde guardarlos. La fase y el precio
 * de cada día reconstruido salen de la evolución de la fase, que los trae.
 */
export function diasTemperatura(res: ScoreHistoryResponse | null | undefined): DailySnapshot[] {
  if (!res) return [];
  const porDia = new Map<string, DailySnapshot>();
  const t = res.temperatura;
  const f = res.fases;
  if (t) {
    const t0 = Date.parse(`${t.desde}T00:00:00Z`);
    const f0 = f ? Date.parse(`${f.desde}T00:00:00Z`) : 0;
    t.scores.forEach((score, i) => {
      const ms = t0 + i * DAY;
      const day = new Date(ms).toISOString().slice(0, 10);
      const j = f ? Math.round((ms - f0) / DAY) : -1;
      const code = f && j >= 0 ? f.fases[j] : undefined;
      const cobertura = t.cobertura[i] ?? 0;
      porDia.set(day, {
        day,
        at: `${day}T00:00:00.000Z`,
        score,
        confianza: cobertura >= 85 ? 'alta' : cobertura >= 60 ? 'media' : 'baja',
        cobertura,
        // Sin la evolución de la fase, ningún nombre: mejor nada que uno inventado.
        fase: (code ? PHASE_FROM_CODE[code] : undefined) ?? ('' as DailySnapshot['fase']),
        bloques: {},
        precio: f && j >= 0 ? (f.precios[j] ?? null) : null,
        reconstruido: true,
      });
    });
  }
  if (res.configured) for (const d of res.days) porDia.set(d.day, d);
  return [...porDia.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Evolución de la fase (desde 2018) y del Score de Oportunidad (/api/historial). */
export function useScoreHistory() {
  return useEnvelopeQuery<ScoreHistoryResponse>(['historial'], '/api/historial', {
    staleTimeMs: 30 * 60_000,
    refetchIntervalMs: 60 * 60_000,
  });
}
