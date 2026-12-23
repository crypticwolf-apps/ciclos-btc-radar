import { AlertTriangle, Eye, Sparkles } from 'lucide-react';
import { useAtalaya } from '@/hooks/useAtalaya';
import { CollapsibleCard, SubTitulo } from '@/components/ui/Collapsible';
import { CuadroNoDisponible } from '@/components/ui/CuadroNoDisponible';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { cx } from '@/lib/format';
import { TONO, fechaAnalisis, horaAnalisis, nombreModelo } from './atalayaComun';

// =============================================================================
// Atalaya AI: el análisis del día, completo.
//
// Lo escribe cada mañana un modelo de DeepSeek con los datos de esta web (el
// servidor comprueba que no use ninguna cifra que no esté en ellos). En el
// móvil va el primero de Análisis → Mercado; en escritorio, a todo el ancho al
// principio del bloque Mercado. Sin la clave de DeepSeek en el servidor, no sale.
// =============================================================================

export function AtalayaCard() {
  const q = useAtalaya();
  const res = q.data?.data;

  if (q.isLoading) return <Skeleton className="h-72" />;
  if (res && !res.configured) return null;
  const a = res?.analisis;
  if (!a) {
    return (
      <CuadroNoDisponible
        id="atalaya-ai"
        title="Atalaya AI"
        icon={<Sparkles size={19} aria-hidden="true" />}
        fuente="DeepSeek"
        onRetry={() => void q.refetch()}
      >
        El análisis de hoy todavía no está listo. Se escribe cada mañana a primera hora con los
        datos de la web; vuelve solo en cuanto esté.
      </CuadroNoDisponible>
    );
  }
  const tono = TONO[a.tono];

  return (
    <CollapsibleCard
      id="atalaya-ai"
      title="Atalaya AI"
      icon={<Sparkles size={19} aria-hidden="true" />}
      subtitle={`Análisis del día · ${fechaAnalisis(a)}`}
      info="Lo escribe cada mañana un modelo de inteligencia artificial (DeepSeek) con los datos de esta web y nada más: el servidor comprueba que todas sus cifras salgan de ellos antes de publicarlo. Describe el contexto; no predice precios ni es una recomendación de inversión."
      badge={<span className={cx('rounded-full border px-2.5 py-0.5 text-xs font-bold', tono.clase)}>{tono.texto}</span>}
    >
      <p className="text-base font-bold leading-snug text-primary sm:text-lg">{a.titular}</p>
      <p className="mt-2 text-sm leading-relaxed text-secondary">{a.resumen}</p>

      <div className="mt-4 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {a.puntos.map((p) => (
          <div key={p.titulo} className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
            <SubTitulo className="text-xs font-bold uppercase tracking-wide text-btc">{p.titulo}</SubTitulo>
            <p className="mt-1 text-sm leading-relaxed text-secondary">{p.texto}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Lista titulo="Riesgos" icono={<AlertTriangle size={15} aria-hidden="true" className="text-bear" />} items={a.riesgos} borde="border-bear" />
        <Lista titulo="Qué vigilar" icono={<Eye size={15} aria-hidden="true" className="text-btc" />} items={a.vigilar} borde="border-btc" />
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        Escrito por {nombreModelo(a.modelo)} a las {horaAnalisis(a)} con los datos de esta web. Lo redacta una
        inteligencia artificial: no es una recomendación de inversión.
      </p>
    </CollapsibleCard>
  );
}

function Lista({ titulo, icono, items, borde }: { titulo: string; icono: React.ReactNode; items: string[]; borde: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
      <SubTitulo className="flex items-center gap-1.5 text-sm font-bold text-primary">
        {icono}
        {titulo}
      </SubTitulo>
      <ul className="mt-2 space-y-1.5">
        {items.map((t) => (
          <li key={t} className={cx('border-l-2 pl-2.5 text-xs leading-relaxed text-secondary', borde)}>
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
