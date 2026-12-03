import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, Copy, Globe, HeartHandshake, Mail, MessagesSquare, Send, Wallet } from 'lucide-react';
import { CollapsibleCard } from '@/components/ui/Collapsible';
import { cx } from '@/lib/format';

// =============================================================================
// Ajustes → «Desarrollado por CrypticWolf».
//
// Quién hace la aplicación, cómo apoyarla y cómo contactar. Usa las piezas que
// ya tiene la aplicación (tarjeta plegable, subtarjetas, tipografías y
// colores): los logotipos de Ethereum y Solana van como SVG en línea, porque el
// juego de iconos del proyecto (lucide) no incluye marcas.
//
// Los enlaces llevan su nombre y su dirección a la vista, no solo un icono: en
// el móvil no hay «pasar el ratón» que explique adónde lleva cada uno.
//
// La dirección de cada cartera se muestra COMPLETA y parte por caracteres
// (`break-all`): a 320 px una cadena de 44 caracteres no cabe de otra forma, y
// cortarla con puntos suspensivos dejaría al usuario sin poder comprobar lo que
// copia.
// =============================================================================

const WALLETS = [
  {
    id: 'eth',
    chain: 'Ethereum',
    ticker: 'ETH',
    address: '0x6Cb6eEC878C4bBF3eb464A597596cD6e8cF11B92',
    color: '#627eea',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path fill="currentColor" fillOpacity="0.6" d="M12 2 5.5 12.3 12 16.1l6.5-3.8z" />
        <path fill="currentColor" d="M12 2v14.1l6.5-3.8z" fillOpacity="0.95" />
        <path fill="currentColor" fillOpacity="0.6" d="M12 17.4 5.5 13.6 12 22l6.5-8.4z" />
      </svg>
    ),
  },
  {
    id: 'sol',
    chain: 'Solana',
    ticker: 'SOL',
    address: 'P1ZjaZzTMSDHWaCeLdp55DhJLsEupNYhNgKJDW1p77w',
    color: '#14f195',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          fill="currentColor"
          d="M6.4 16.3a.8.8 0 0 1 .56-.23h13.9c.35 0 .53.43.28.68l-2.74 2.74a.8.8 0 0 1-.56.23H3.94a.4.4 0 0 1-.28-.68zM6.4 4.28A.8.8 0 0 1 6.96 4h13.9c.35 0 .53.43.28.68l-2.74 2.74a.8.8 0 0 1-.56.23H3.94a.4.4 0 0 1-.28-.68zM17.6 10.25a.8.8 0 0 0-.56-.23H3.14a.4.4 0 0 0-.28.68l2.74 2.74a.8.8 0 0 0 .56.23h13.9a.4.4 0 0 0 .28-.68z"
        />
      </svg>
    ),
  },
] as const;

const LINKS: { label: string; detalle: string; href: string; color: string; icon: ReactNode }[] = [
  {
    label: 'Telegram',
    detalle: 't.me/CryptoAtalaya',
    href: 'https://t.me/CryptoAtalaya',
    color: '#229ed9',
    icon: <Send size={17} aria-hidden="true" />,
  },
  {
    label: 'Web',
    detalle: 'cryptoatalaya.com',
    href: 'https://cryptoatalaya.com/',
    color: '#f7931a',
    icon: <Globe size={17} aria-hidden="true" />,
  },
  {
    label: 'Cartera',
    detalle: 'cartera.cryptoatalaya.com',
    href: 'https://cartera.cryptoatalaya.com/',
    color: '#10b981',
    icon: <Wallet size={17} aria-hidden="true" />,
  },
  {
    label: 'Correo',
    detalle: 'cryptoatalaya@gmail.com',
    href: 'mailto:cryptoatalaya@gmail.com',
    color: '#8b5cf6',
    icon: <Mail size={17} aria-hidden="true" />,
  },
];

export function DeveloperCard() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  // El aviso se borra solo; si el componente desaparece antes, se cancela para
  // no tocar el estado de algo desmontado.
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  async function copyAddress(id: string, address: string) {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      // El portapapeles moderno exige contexto seguro y permiso. Si falla, se
      // copia con el método antiguo antes de darse por vencido.
      const field = document.createElement('textarea');
      field.value = address;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(field);
      }
    }

    setCopied(id);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(null), 2200);
  }

  return (
    <CollapsibleCard
      title="Desarrollado por CrypticWolf"
      subtitle="Quién hace Ciclos Crypto, cómo apoyarlo y contacto"
      titleClassName="text-primary"
    >
      {/* Presentación */}
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-amber-600 text-base font-black tracking-tight text-white shadow-lg shadow-orange-500/25"
        >
          CW
        </span>
        <span className="min-w-0">
          <span className="block text-base font-bold leading-tight text-primary">CrypticWolf</span>
          <span className="mt-0.5 block text-xs leading-snug text-muted">
            Herramientas independientes para Bitcoin y cripto, en español
          </span>
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-secondary">
        Ciclos Crypto es un proyecto independiente: datos públicos, explicados con calma y sin
        ruido, para seguir el ciclo de Bitcoin y de las altcoins. Si te resulta útil, puedes apoyar
        su desarrollo; cada aportación ayuda a mantenerlo y a seguir mejorándolo.
      </p>

      {/* Apoyo */}
      <p className="mt-5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
        <HeartHandshake size={14} aria-hidden="true" className="text-btc" />
        Apoya el desarrollo
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {WALLETS.map((w) => {
          const isCopied = copied === w.id;
          return (
            <div key={w.id} className="liquid-subcard min-w-0 rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: `${w.color}1f`, color: w.color }}
                  >
                    {w.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-primary">
                      {w.chain}
                    </span>
                    <span className="block text-[11px] leading-tight text-muted">{w.ticker}</span>
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => void copyAddress(w.id, w.address)}
                  aria-label={`Copiar dirección de ${w.chain}`}
                  className={cx(
                    'liquid-action flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors',
                    // El «!» gana a `.liquid-action:hover`, que pinta de naranja
                    // el botón bajo el cursor y se comía el verde de confirmado.
                    isCopied ? '!text-bull' : 'text-secondary',
                  )}
                >
                  {isCopied ? <Check size={15} /> : <Copy size={15} />}
                  {isCopied ? 'Copiada' : 'Copiar'}
                </button>
              </div>

              <p className="mt-2 select-all break-all font-mono text-[11px] leading-relaxed text-muted">
                {w.address}
              </p>
            </div>
          );
        })}
      </div>

      {/* Un solo aviso para las dos tarjetas: los lectores de pantalla lo leen
          al cambiar, sin robar el foco del botón que acaba de pulsarse. */}
      <p aria-live="polite" className="mt-2 h-4 text-center text-xs text-bull">
        {copied ? 'Dirección copiada' : ''}
      </p>

      {/* Contacto y proyectos */}
      <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
        <MessagesSquare size={14} aria-hidden="true" className="text-btc" />
        Contacto y proyectos
      </p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {LINKS.map((l) => {
          const correo = l.href.startsWith('mailto:');
          return (
            <li key={l.label} className="min-w-0">
              <a
                href={l.href}
                target={correo ? undefined : '_blank'}
                rel="noreferrer noopener"
                className="liquid-subcard group flex min-h-14 items-center gap-3 rounded-xl p-3 transition-colors hover:border-orange-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: `${l.color}1f`, color: l.color }}
                >
                  {l.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight text-primary">{l.label}</span>
                  <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted">{l.detalle}</span>
                </span>
                {correo ? (
                  <Mail size={15} aria-hidden="true" className="shrink-0 text-muted transition-colors group-hover:text-btc" />
                ) : (
                  <ArrowUpRight
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-muted transition-colors group-hover:text-btc"
                  />
                )}
                {!correo && <span className="sr-only"> (se abre en otra pestaña)</span>}
              </a>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 border-t border-white/10 pt-3 text-center text-[11px] text-muted">
        © {new Date().getFullYear()} CrypticWolf · Ciclos Crypto
      </p>
    </CollapsibleCard>
  );
}
