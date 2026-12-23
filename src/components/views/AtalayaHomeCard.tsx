import { ArrowRight, Binoculars } from 'lucide-react';
import { useAtalaya } from '@/hooks/useAtalaya';
import { Card } from '@/components/ui/Card';
import { EmblemaAtalaya } from '@/components/ui/EmblemaAtalaya';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { fechaAnalisis } from '@/components/sections/atalayaComun';
import { ConCifras, EtiquetaTono, MarcoAtalaya, NombreAtalaya } from '@/components/sections/AtalayaPiezas';

// Inicio → Atalaya AI: el titular, el resumen y lo primero que vigilar del
// análisis del día, y el acceso al completo (Análisis → Mercado). Es la tarjeta
// que más destaca de Inicio: marco dorado, el emblema con su luz y el único
// botón relleno. Sin la clave de DeepSeek en el servidor, no sale.

export function AtalayaHomeCard({ onOpen }: { onOpen?: () => void }) {
  const q = useAtalaya();
  const res = q.data?.data;
  if (q.isLoading) return <Skeleton className="h-[490px]" />;
  if (res && !res.configured) return null;
  const a = res?.analisis;

  return (
    <MarcoAtalaya tono={a?.tono ?? 'neutral'}>
      <Card className="atalaya overflow-hidden !p-4 sm:!p-5">
        <div className="flex items-center gap-3">
          <EmblemaAtalaya className="h-14 w-14" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold leading-tight tracking-tight">
              <NombreAtalaya />
            </h2>
            <p className="mt-0.5 text-xs leading-tight text-muted">
              Análisis del día{a && <span className="block">{fechaAnalisis(a)}</span>}
            </p>
          </div>
          {a && <EtiquetaTono tono={a.tono} />}
        </div>

        {a ? (
          <>
            <p className="mt-4 text-balance text-xl font-extrabold leading-snug tracking-tight text-primary">
              <ConCifras texto={a.titular} className="atalaya-cifra font-extrabold" />
            </p>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              <ConCifras texto={a.resumen} />
            </p>
            {a.vigilar[0] && (
              <div className="atalaya-panel mt-3.5 flex gap-2.5 rounded-xl px-3 py-2.5">
                <Binoculars size={17} className="mt-0.5 shrink-0 text-amber-700 dark:text-btc" aria-hidden="true" />
                <p className="min-w-0 text-[13px] leading-relaxed text-secondary">
                  <span className="block font-bold text-primary">Qué vigilar</span>
                  <ConCifras texto={a.vigilar[0]} />
                </p>
              </div>
            )}
          </>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-muted">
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
            className="atalaya-boton mt-4 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-white"
          >
            Leer el análisis completo
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        )}
      </Card>
    </MarcoAtalaya>
  );
}
