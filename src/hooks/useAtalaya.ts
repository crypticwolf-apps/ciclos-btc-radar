import { useEnvelopeQuery } from './useEnvelopeQuery';
import type { AtalayaResponse } from '@/types/atalaya';

/** Atalaya AI: el análisis del día (se escribe una vez al día, a primera hora). */
export function useAtalaya() {
  return useEnvelopeQuery<AtalayaResponse>(['atalaya'], '/api/atalaya', {
    staleTimeMs: 30 * 60_000,
    refetchIntervalMs: 60 * 60_000,
  });
}
