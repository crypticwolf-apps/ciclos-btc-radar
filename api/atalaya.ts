import type { IncomingMessage, ServerResponse } from 'node:http';
import { errorMessage, nowUtc, parseQuery, preflight, sendError, sendOk } from './_lib/respond.js';
import { rateLimited } from './_lib/guard.js';
import { cronAutorizado } from './_lib/alerts.js';
import { waitUntil } from './_lib/waitUntil.js';
import { atalayaConfigurado, generarAnalisis, leerAnalisis, tocaGenerar } from './_lib/atalaya/index.js';
import { readEnv } from './_lib/runtimeEnv.js';

// =============================================================================
// /api/atalaya → Atalaya AI, el análisis del día.
//
//   GET              → el último análisis guardado (y si está configurado).
//   GET ?generar=1   → lo genera (solo la tarea programada de las 04:30 UTC).
//
// Sin la clave de DeepSeek o sin Redis, `configured: false` y la app no
// enseña la tarjeta. Si falta el de hoy pasada la hora de la tarea, la primera
// visita lo pide por detrás (y lo ve la siguiente).
// =============================================================================

/** La web misma: de ahí lee los datos del día, como cualquier visitante. */
function baseDe(req: IncomingMessage): string {
  const produccion = readEnv('VERCEL_PROJECT_PRODUCTION_URL');
  const host = produccion || String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '');
  return host.startsWith('http') ? host : `https://${host}`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (preflight(req, res)) return;
  if (rateLimited(req, res)) return;

  try {
    if (parseQuery(req).get('generar') === '1') {
      if (!cronAutorizado(req)) {
        sendError(res, 401, 'Solo la tarea programada puede generar el análisis.');
        return;
      }
      const r = await generarAnalisis(baseDe(req));
      sendOk(res, { ok: r.ok, fecha: r.analisis?.fecha ?? null, motivo: r.motivo ?? null, intentos: r.intentos }, [], 0);
      return;
    }

    const configured = atalayaConfigurado();
    const analisis = configured ? await leerAnalisis() : null;
    if (configured && tocaGenerar(analisis)) waitUntil(generarAnalisis(baseDe(req)));
    sendOk(
      res,
      { configured, analisis },
      [
        {
          provider: 'atalaya:deepseek',
          status: analisis ? 'live' : 'unavailable',
          fetchedAt: analisis?.generadoEn ?? nowUtc(),
          ...(configured ? {} : { note: 'Sin DEEPSEEK_API_KEY o sin Redis (Upstash) en el servidor.' }),
        },
      ],
      5 * 60,
    );
  } catch (err) {
    sendError(res, 502, errorMessage(err));
  }
}
