import { ArrowRight, Sparkles } from 'lucide-react';
import { useAtalaya } from '@/hooks/useAtalaya';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { cx } from '@/lib/format';
import { TONO, fechaAnalisis } from '@/components/sections/atalayaComun';

// Inicio → Atalaya AI: el titular y el resumen del análisis del día, y un
// acceso al análisis completo (Análisis → Mercado). Sin la clave de DeepSeek en
// el servidor, no sale.

export function AtalayaHomeCard({ onOpen }: { onOpen?: () => void }) {
  const q = useAtalaya();
  const res = q.data?.data;
  if (q.isLoading) return <Skeleton className="h-[240px]" />;
  if (res && !res.configured) return null;
  const a = res?.analisis;

  return (
    <Card className="!p-4 sm:!p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-primary sm:text-base">
            <Sparkles size={16} aria-hidden="true" className="text-btc" />
            Atalaya AI
          </h2>
          <p className="mt-0.5 text-[11px] text-muted">{a ? `Análisis del día · ${fechaAnalisis(a)}` : 'Análisis del día'}</p>
        </div>
        {a && (
          <span className={cx('shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold', TONO[a.tono].clase)}>
            {TONO[a.tono].texto}
          </span>
        )}
      </div>

      {a ? (
        <>
          <p className="mt-2 text-[15px] font-bold leading-snug text-primary">{a.titular}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-secondary">{a.resumen}</p>
        </>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted">
          <span className="mr-1.5 inline-block rounded-full border border-white/15 px-2 py-0.5 text-[11px] font-semibold">No disponible</span>
          El análisis de hoy se escribe a primera hora; aparecerá aquí en cuanto esté.
        </p>
      )}

      {a && onOpen && (
        <a
          href="?vista=analisis#atalaya-ai"
          onClick={(event) => {
            event.preventDefault();
            onOpen();
          }}
          className="liquid-action mt-4 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-secondary"
        >
          Leer el análisis completo
          <ArrowRight size={15} aria-hidden="true" />
        </a>
      )}
    </Card>
  );
}
