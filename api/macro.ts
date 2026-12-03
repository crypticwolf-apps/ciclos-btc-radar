import type { IncomingMessage, ServerResponse } from 'node:http';
import { preflight, sendOk, sendError, settle, errorMessage, parseQuery } from './_lib/respond.js';
import { rateLimited } from './_lib/guard.js';
import { getMacro, getMacroHistory, macroIds } from './_lib/providers/fred.js';

// =============================================================================
// /api/macro             → bloque macro (FRED; algunos indicadores, de su
//                          fuente oficial: BLS o BEA). Sin FRED_API_KEY, 'locked'.
// /api/macro?serie=<id>  → el histórico largo de un indicador, para la ventana
//                          que se abre al tocar su tarjeta.
// =============================================================================

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (preflight(req, res)) return;
  if (rateLimited(req, res)) return;

  const serie = parseQuery(req).get('serie');
  if (serie != null) {
    if (!macroIds().includes(serie)) {
      sendError(res, 400, 'Indicador desconocido.');
      return;
    }
    try {
      const { data, meta } = await getMacroHistory(serie);
      // Datos mensuales o más lentos: una hora en el borde basta de sobra.
      sendOk(res, data, [meta], 60 * 60);
    } catch (err) {
      sendError(res, 502, errorMessage(err));
    }
    return;
  }

  try {
    const macro = await settle('fred', getMacro());
    // 1 h en el borde: hay series diarias dentro; las mensuales llevan su
    // propia caché más larga en el proveedor.
    sendOk(res, { macro: macro.data }, [macro.meta], 60 * 60);
  } catch (err) {
    sendError(res, 502, errorMessage(err));
  }
}
