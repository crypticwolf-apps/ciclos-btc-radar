import { ChevronDown, TrendingDown, TrendingUp } from 'lucide-react';
import type { MarketData, ScoreBlock } from '@/types';
import { CollapsibleCard, useTarjetasFijas } from '@/components/ui/Collapsible';
import { FreshnessTag } from '@/components/ui/FreshnessTag';
import { ScoreHistoryCard } from './ScoreHistoryCard';
import { hayTemperatura, useScoreHistory } from '@/hooks/useScoreHistory';
import { TermometroCard } from './TermometroCard';
import { Columnas } from '@/components/layout/Columnas';
import { riesgoDe } from '@/lib/score/opportunityScore';
import { tramoDe, varsDe } from '@/components/ui/TermometroCristal';
import { cx, formatDateEs, formatNumberEs } from '@/lib/format';

// =============================================================================
// Vista «Temperatura» (Temperatura del mercado): el ÚNICO sitio de la aplicación
// donde aparece el score con su desglose.
//
// La idea es que el número no haya que creérselo: debajo está el desglose por
// bloques con su nota, su peso efectivo y los datos exactos que ha usado cada
// uno, más la confianza del cálculo y qué fuentes faltan.
//
// Aquí solo hay datos. Cómo se calcula el score y qué significa cada bloque se
// explica en Ajustes → Información, no repartido por las tarjetas.
//
// Todas las cifras se enseñan en su lectura de riesgo (`riesgoDe`): 0 = contexto
// más favorable, 100 = riesgo máximo, igual que el termómetro.
// =============================================================================


export function SummarySection({ data }: { data: MarketData }) {
  const { opportunity } = data;
  const hayMotivos = opportunity.suben.length > 0 || opportunity.bajan.length > 0;

  const historial = useScoreHistory().data?.data;
  // Sin histórico guardado ni reconstruido (si falla la reconstrucción), la evolución no sale.
  const sinHistorial = historial != null && !hayTemperatura(historial);
  // La temperatura y la fase de ahora: el punto de hoy de su evolución.
  const actual = { opportunity: data.opportunity, fase: data.fase.id, precio: data.bitcoin.precio };

  // En el orden del móvil. En escritorio estos cuadros van sueltos en la hoja
  // única (views/HojaEscritorio).
  return (
    <Columnas
      items={[
        { clave: 'termometro', nodo: <TermometroCard data={data} /> },
        ...(hayMotivos
          ? [
              {
                clave: 'motivos',
                nodo: (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <MotivosCard data={data} sentido="reduce" />
                    <MotivosCard data={data} sentido="aumenta" />
                  </div>
                ),
              },
            ]
          : []),
        { clave: 'desglose', nodo: <DesgloseCard data={data} /> },
        { clave: 'fase', nodo: <ScoreHistoryCard parte="fase" actual={actual} /> },
        // Sin histórico guardado en el servidor (sin Redis), no sale.
        ...(sinHistorial ? [] : [{ clave: 'evolucion', nodo: <ScoreHistoryCard parte="temperatura" actual={actual} /> }]),
      ]}
    />
  );
}

/** Qué reduce el riesgo (los bloques que suben la nota) o qué lo aumenta. */
export function MotivosCard({ data, sentido }: { data: MarketData; sentido: 'reduce' | 'aumenta' }) {
  const { opportunity } = data;
  return sentido === 'reduce' ? (
    <ReasonList
      title="Qué reduce el riesgo"
      icon={<TrendingDown size={16} className="text-bull" />}
      reasons={opportunity.suben}
      tone="bull"
    />
  ) : (
    <ReasonList
      title="Qué aumenta el riesgo"
      icon={<TrendingUp size={16} className="text-bear" />}
      reasons={opportunity.bajan}
      tone="bear"
    />
  );
}

/**
 * Los bloques del cálculo, de un vistazo: una fila por bloque con su barra de
 * riesgo y su nota. En el móvil, al tocar una fila se abre qué datos usa y su
 * peso exacto; en escritorio, todo fijo y abierto, como el resto de la hoja.
 */
export function DesgloseCard({ data, columnas }: { data: MarketData; columnas?: 'dos' | 'ancho' }) {
  const { opportunity } = data;
  return (
    <CollapsibleCard
      title="Desglose por bloques"
      subtitle={`${opportunity.bloquesTotales} bloques · 0 = favorable, 100 = riesgo`}
      titleClassName="text-primary"
    >
      {/* Escritorio: en su columna, los bloques en una rejilla de dos (`dos`),
          cada fila a la altura del más alto y, si sobra uno, a todo el ancho; a
          todo el ancho de la zona (`ancho`), en filas que se reparten el ancho
          sin dejar celdas vacías. En el móvil, una lista. */}
      <div
        className={
          columnas === 'dos'
            ? 'grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2'
            : columnas === 'ancho'
              ? 'flex flex-wrap gap-2 [&>*]:min-w-0 [&>*]:flex-[1_1_17rem]'
              : 'space-y-1.5'
        }
      >
        {/* Del bloque que más pesa al que menos (peso nominal); a igual peso, el orden del cálculo. */}
        {[...opportunity.bloques].sort((a, b) => b.weight - a.weight).map((block: ScoreBlock) => (
          <BlockRow key={block.id} block={block} />
        ))}
      </div>
    </CollapsibleCard>
  );
}

function ReasonList({
  title,
  icon,
  reasons,
  tone,
}: {
  title: string;
  icon: React.ReactNode;
  reasons: string[];
  tone: 'bull' | 'bear';
}) {
  return (
    <CollapsibleCard
      title={title}
      titleClassName="text-primary"
      icon={icon}
      // Una cifra suelta bajo el título parecía un subtítulo huérfano; como
      // chapa al lado del título se lee por lo que es: cuántos motivos hay dentro.
      contador={
        <span
          className={cx(
            'inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-xs font-bold',
            tone === 'bull' ? 'border-bull/40 bg-bull/10 text-bull' : 'border-bear/40 bg-bear/10 text-bear',
          )}
        >
          {reasons.length}
        </span>
      }
    >
      {reasons.length === 0 ? (
        <p className="mt-2 text-xs text-muted">Ningún bloque destaca en este sentido ahora mismo.</p>
      ) : (
        <ul className="space-y-1.5">
          {reasons.map((reason) => (
            <li
              key={reason}
              className={cx(
                'rounded-lg border-l-2 bg-white/5 px-2.5 py-2 text-xs leading-relaxed text-secondary',
                tone === 'bull' ? 'border-bull' : 'border-bear',
              )}
            >
              {reason}
            </li>
          ))}
        </ul>
      )}
    </CollapsibleCard>
  );
}

function BlockRow({ block }: { block: ScoreBlock }) {
  const unavailable = block.score == null;
  const riesgo = unavailable ? null : riesgoDe(block.score!);
  const tramo = riesgo == null ? null : tramoDe(riesgo);
  // En escritorio, fijo y abierto como todo lo demás; en el móvil se pliega.
  const fija = useTarjetasFijas();
  const Caja = fija ? 'div' : 'details';
  const Cabecera = fija ? 'div' : 'summary';

  return (
    // En el móvil, cerrada de serie: la fila ya dice lo importante (cuánto
    // riesgo marca el bloque y cuánto pesa); los datos que usa, al tocarla.
    <Caja
      data-peso-nominal={block.weight}
      className="liquid-subcard group rounded-xl"
      style={tramo ? varsDe(tramo) : undefined}
    >
      <Cabecera
        className={cx(
          'grid min-h-12 list-none items-center gap-x-3 px-3 py-2 [&::-webkit-details-marker]:hidden',
          fija ? 'grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_auto]' : 'cursor-pointer grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_auto_auto]',
        )}
      >
        <span className="min-w-0">
          {/* Baja de línea si no cabe, en vez de cortarse («Ciclo y distan…»). */}
          <span className="block text-[13px] font-semibold leading-tight text-primary sm:text-sm">{block.label}</span>
          <span className="block truncate text-[11px] text-muted">
            {unavailable ? 'Sin datos' : `Peso ${formatNumberEs(block.effectiveWeight, 0)} %`}
          </span>
        </span>
        {/* La barra de riesgo del bloque, 0-100, del color de su tramo del termómetro. */}
        <span className="termo-celda block h-2.5 overflow-hidden rounded-full" aria-hidden="true">
          {riesgo != null && (
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.max(4, riesgo)}%`,
                background: 'linear-gradient(180deg, var(--tc-claro), var(--tc-color) 55%, var(--tc-oscuro))',
                boxShadow: '0 0 8px color-mix(in srgb, var(--tc-color) 45%, transparent)',
              }}
            />
          )}
        </span>
        <span
          className={cx(
            'w-10 shrink-0 rounded-lg py-0.5 text-center font-mono text-sm font-bold tabular-nums',
            riesgo == null ? 'termo-celda text-muted' : 'termo-celda-activa termo-texto',
          )}
        >
          {riesgo ?? '—'}
        </span>
        {!fija && (
          <ChevronDown size={16} className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
        )}
      </Cabecera>
      <div className="border-t border-white/10 px-3 py-2.5">
        <p className="text-xs leading-relaxed text-secondary">{block.explanation}</p>
        <p className="mt-1 text-[11px] text-muted">
          {unavailable
            ? 'Sin datos: su peso se ha repartido entre los demás bloques.'
            : `Peso efectivo ${formatNumberEs(block.effectiveWeight, 1)} % (nominal ${block.weight} %).`}
        </p>
        {block.inputs.length > 0 && (
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            {block.inputs.map((input) => (
              <div key={input.label} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 text-[11px]">
                {/* Baja de línea si no cabe, en vez de cortarse («Tendencia d…»). */}
                <dt className="min-w-0 leading-snug text-muted">{input.label}</dt>
                <dd className="text-right font-mono text-secondary">{input.value}</dd>
                {/* La aclaración, debajo y a la derecha: al lado no cabía. */}
                {input.nota && <dd className="col-span-2 text-right text-[10px] leading-tight text-muted">{input.nota}</dd>}
              </div>
            ))}
          </dl>
        )}
        {block.updatedAt && (
          <p className="mt-2 flex items-center gap-2 text-[10px] text-muted">
            <FreshnessTag freshness="diario" compact /> dato del {formatDateEs(block.updatedAt)}
          </p>
        )}
      </div>
    </Caja>
  );
}
