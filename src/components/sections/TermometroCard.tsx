import type { MarketData } from '@/types';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { CollapsibleCard, SubTitulo } from '@/components/ui/Collapsible';
import { EtiquetaContexto, TermometroCristal } from '@/components/ui/TermometroCristal';
import { diasTemperatura, useScoreHistory } from '@/hooks/useScoreHistory';
import { cambioComparable, conHoy } from '@/lib/score/snapshot';
import { cx, formatNumberEs, formatPercent } from '@/lib/format';

const CONFIANZA_TEXTO: Record<string, string> = {
  alta: 'Todas o casi todas las fuentes han respondido.',
  media: 'Falta alguna fuente; los pesos se han redistribuido entre las disponibles.',
  baja: 'Faltan varias fuentes: el resultado es orientativo.',
};

/**
 * «Temperatura del mercado»: el termómetro con su resumen, la confianza del
 * cálculo y la escala. En el móvil abre la pestaña Temperatura; en escritorio va
 * arriba del todo, con lo esencial.
 */
export function TermometroCard({ data, motivos = false }: { data: MarketData; motivos?: boolean }) {
  const { opportunity, bitcoin, indicators } = data;
  // Score de hace 7 días para la marca del termómetro (la misma consulta que
  // la tarjeta del histórico: no hace otra petición). Sin histórico, sin marca.
  const historial = useScoreHistory().data?.data;
  // Contado desde hoy, con el dato de ahora: el mismo cambio que enseña la
  // evolución de la temperatura.
  // Con los mismos bloques a los dos lados (cambioComparable): el pasado puede
  // estar reconstruido sin derivados ni red.
  const dias = diasTemperatura(historial);
  const cambio7 = dias.length > 0 ? cambioComparable(conHoy(dias, opportunity), opportunity.bloques, 7) : null;
  const hace7 = cambio7 == null ? null : opportunity.score - cambio7;

  return (
    <CollapsibleCard
      title="Temperatura del mercado"
      subtitle="Frío = oportunidad · Caliente = riesgo"
      titleClassName="text-primary"
      // Plegada, la cabecera dice la cifra y el contexto; abierta lo dice el termómetro.
      badge={<EtiquetaContexto opportunity={opportunity} />}
      badgeSoloCerrada
    >
      {/* Puede crecer al alargar el cuadro en escritorio; lo de dentro, centrado. */}
      <div data-crece className="relative flex flex-col items-center justify-center gap-4">
        <div className="text-center">
          <p className="max-w-xl text-sm leading-relaxed text-secondary">
            {opportunity.resumen}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="text-[11px] text-muted">
              RSI {indicators.rsi == null ? '—' : formatNumberEs(indicators.rsi, 1)} · Miedo y codicia {indicators.fearGreed ?? '—'} ·{' '}
              {formatPercent(bitcoin.drawdownDesdeAth)} ATH
            </span>
          </div>
        </div>
        <TermometroCristal opportunity={opportunity} hace7={hace7} />
      </div>

      {/* Confianza y cobertura: nunca se presenta el número como certeza. */}
      <div className="relative mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-center">
        <span className="text-xs font-semibold text-secondary">
          Confianza{' '}
          <span
            className={cx(
              opportunity.confianza === 'alta'
                ? 'text-bull'
                : opportunity.confianza === 'media'
                  ? 'text-btc'
                  : 'text-bear',
            )}
          >
            {opportunity.confianza}
          </span>
        </span>
        <span className="text-[11px] text-muted">
          {opportunity.bloquesDisponibles} de {opportunity.bloquesTotales} bloques ·{' '}
          {opportunity.cobertura}% del peso
        </span>
        <span className="w-full text-[11px] leading-tight text-muted">
          {CONFIANZA_TEXTO[opportunity.confianza]}
          {opportunity.faltantes.length > 0 && ` Sin datos: ${opportunity.faltantes.join(', ')}.`}
        </span>
      </div>

      <p className="relative mt-3 text-center text-[10px] text-muted sm:text-xs">
        0 = frío, contexto más favorable · 100 = caliente, riesgo máximo
      </p>

      {/* Escritorio: qué la baja y qué la sube, aquí dentro y no en dos cuadros
          sueltos que dejaban el termómetro flotando en un cuadro estirado. */}
      {motivos && (opportunity.suben.length > 0 || opportunity.bajan.length > 0) && (
        <div className="relative mt-4 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
          <Motivos titulo="Qué reduce el riesgo" tono="bull" motivos={opportunity.suben} />
          <Motivos titulo="Qué aumenta el riesgo" tono="bear" motivos={opportunity.bajan} />
        </div>
      )}
    </CollapsibleCard>
  );
}

function Motivos({ titulo, tono, motivos }: { titulo: string; tono: 'bull' | 'bear'; motivos: string[] }) {
  const Icono = tono === 'bull' ? TrendingDown : TrendingUp;
  return (
    <div className="min-w-0">
      <SubTitulo className="flex items-center gap-1.5 text-sm font-bold text-primary">
        <Icono size={16} aria-hidden="true" className={tono === 'bull' ? 'text-bull' : 'text-bear'} />
        {titulo}
        <span
          className={cx(
            'ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-xs font-bold',
            tono === 'bull' ? 'border-bull/40 bg-bull/10 text-emerald-700 dark:text-bull' : 'border-bear/40 bg-bear/10 text-red-700 dark:text-bear',
          )}
        >
          {motivos.length}
        </span>
      </SubTitulo>
      {motivos.length === 0 ? (
        <p className="mt-2 text-xs text-muted">Ningún bloque destaca en este sentido ahora mismo.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {motivos.map((m) => (
            <li
              key={m}
              className={cx(
                'rounded-lg border-l-2 bg-white/5 px-2.5 py-2 text-xs leading-relaxed text-secondary',
                tono === 'bull' ? 'border-bull' : 'border-bear',
              )}
            >
              {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
