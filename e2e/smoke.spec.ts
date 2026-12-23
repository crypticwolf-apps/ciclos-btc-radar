import { expect, test, type Page } from '@playwright/test';
// @ts-expect-error — módulo JS de datos de ejemplo, sin tipos.
import { atalaya, route } from './fixtures.mjs';

// =============================================================================
// Pruebas de pantalla: que cada pantalla abra, enseñe lo suyo y no se rompa.
//
// Con datos de ejemplo en lugar de las APIs reales (e2e/fixtures.mjs). Lo que
// comprueban es lo que un test unitario no ve: un error de render que deje la
// pantalla en blanco, un cuadro que se salga a lo ancho en el móvil, o que la
// app no aguante que el servidor no responda.
// =============================================================================

/** Abre una pantalla con los datos de ejemplo y recoge los errores de la página. */
async function abrir(page: Page, url: string, tema: 'dark' | 'light' = 'dark') {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  // Exchanges externos fuera: la prueba no depende de internet.
  await page.route(/binance\.com|okx\.com|bybit\.com/, (r) => r.abort());
  await route(page);
  await page.addInitScript((t) => localStorage.setItem('ciclos-btc-theme', t), tema);
  await page.goto(url);
  return errores;
}

/** La página no se sale a lo ancho (nada de scroll horizontal en el móvil). */
async function sinDesbordar(page: Page) {
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra).toBeLessThanOrEqual(0);
}

const PANTALLAS: { nombre: string; url: string; textos: string[] }[] = [
  { nombre: 'Inicio', url: '/', textos: ['Fase estimada del ciclo', 'Ver precio'] },
  { nombre: 'Ciclo BTC', url: '/?vista=ciclos', textos: ['Precio de Bitcoin', 'Fase actual', 'Histórico de halvings'] },
  { nombre: 'Altseason', url: '/?vista=ciclos&sub=altseason', textos: ['Altseason Score', 'Ranking de altcoins'] },
  // La antigua subpestaña Comparativa: el enlace lleva a sus cuadros, al final de Ciclo BTC.
  { nombre: 'Comparativa (enlace antiguo)', url: '/?vista=ciclos&sub=comparativa', textos: ['Dónde está cada ciclo', 'A la misma altura del ciclo'] },
  { nombre: 'Temperatura', url: '/?vista=temperatura', textos: ['Temperatura del mercado', 'La fase del ciclo, día a día'] },
  { nombre: 'Análisis · Mercado', url: '/?vista=analisis', textos: ['Presión del mercado', 'Fear & Greed Index'] },
  { nombre: 'Análisis · On-chain', url: '/?vista=analisis&sub=onchain', textos: ['Divergencia on-chain', 'Valoración del ciclo'] },
  { nombre: 'Análisis · Macro', url: '/?vista=analisis&sub=macro', textos: ['Entorno macro'] },
  { nombre: 'Ajustes', url: '/?vista=ajustes', textos: ['Información', 'Alertas'] },
];

for (const tema of ['dark', 'light'] as const) {
  for (const p of PANTALLAS) {
    test(`${p.nombre} (${tema === 'dark' ? 'oscuro' : 'claro'}) abre sin errores`, async ({ page }) => {
      const errores = await abrir(page, p.url, tema);
      for (const texto of p.textos) {
        await expect(page.getByText(texto, { exact: false }).first()).toBeVisible();
      }
      // Recorre la pantalla entera: así se montan también los cuadros que
      // esperan a estar a la vista.
      for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(800);
      await sinDesbordar(page);
      expect(errores).toEqual([]);
    });
  }
}

test('Ciclos tiene dos subpestañas y la comparativa va al final de Ciclo BTC', async ({ page }) => {
  const errores = await abrir(page, '/?vista=ciclos&sub=comparativa');
  // El enlace antiguo se reescribe: Ciclo BTC, en sus cuadros de la comparativa.
  await expect(page).toHaveURL(/vista=ciclos(?!.*sub=)/);
  await expect(page).toHaveURL(/#zona-comparativa$/);
  await expect(page.getByText('Dónde está cada ciclo').first()).toBeInViewport({ timeout: 10_000 });
  const apartados = page.getByRole('navigation', { name: 'Apartados de Ciclos' }).getByRole('button');
  await expect(apartados).toHaveText(['Ciclo BTC', 'Altseason']);
  expect(errores).toEqual([]);
});

test('Inicio lleva al precio de Bitcoin y a la temperatura del mercado', async ({ page }) => {
  const errores = await abrir(page, '/');
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  // El gráfico del precio ya no está en Inicio: es lo primero de Ciclo BTC.
  await expect(page.locator('summary').filter({ hasText: 'Precio de Bitcoin' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ver precio', exact: true }).click();
  await expect(page).toHaveURL(/vista=ciclos/);
  await expect(page.locator('summary').filter({ hasText: 'Precio de Bitcoin' })).toBeVisible();

  // Debajo del Altseason, el termómetro nuevo con su acceso a la pestaña.
  await page.goto('/');
  const termometro = page.getByRole('meter', { name: 'Temperatura del mercado' });
  for (let i = 0; i < 6 && !(await termometro.count()); i++) await page.mouse.wheel(0, 900);
  await expect(termometro).toBeVisible();
  await page.getByRole('link', { name: 'Ver temperatura del mercado' }).click();
  await expect(page).toHaveURL(/vista=temperatura/);
  await expect(page.getByText('Desglose por bloques')).toBeVisible();
  expect(errores).toEqual([]);
});

test('Inicio lleva directo a la fase actual y al miedo y codicia', async ({ page }) => {
  const errores = await abrir(page, '/');
  await expect(page.getByRole('img', { name: /^Fase estimada del ciclo/ })).toBeVisible();
  // El miedo y codicia va al final y se carga al acercarse.
  const barraMiedo = page.getByRole('img', { name: /^Índice de miedo y codicia/ });
  for (let i = 0; i < 8 && !(await barraMiedo.count()); i++) await page.mouse.wheel(0, 900);
  await expect(barraMiedo).toBeVisible();

  // «Ver fase del ciclo»: a la tarjeta «Fase actual», al final de Ciclo BTC,
  // arriba de la pantalla aunque la pestaña empiece por el gráfico del precio.
  await page.getByRole('link', { name: 'Ver fase del ciclo' }).click();
  await expect(page).toHaveURL(/vista=ciclos/);
  const fase = page.locator('#fase-actual');
  await expect(fase).toBeInViewport();
  await expect.poll(() => fase.evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(80);

  // «Ver sentimiento del mercado»: a su tarjeta en Análisis.
  await page.goto('/');
  const verMiedo = page.getByRole('link', { name: 'Ver sentimiento del mercado' });
  for (let i = 0; i < 8 && !(await verMiedo.count()); i++) await page.mouse.wheel(0, 900);
  await verMiedo.click();
  await expect(page).toHaveURL(/vista=analisis/);
  const miedo = page.locator('#miedo-codicia');
  await expect(miedo).toBeInViewport();
  await expect(miedo.getByRole('img', { name: /^Índice de miedo y codicia/ })).toBeVisible();
  expect(errores).toEqual([]);
});

test('los enlaces antiguos a «Oportunidad» abren la pestaña Temperatura', async ({ page }) => {
  const errores = await abrir(page, '/?vista=oportunidad');
  await expect(page.getByRole('meter', { name: 'Temperatura del mercado' })).toBeVisible();
  await expect(page).toHaveURL(/vista=temperatura/);
  await expect(page.getByRole('button', { name: 'Temperatura' })).toHaveAttribute('aria-current', 'page');
  expect(errores).toEqual([]);
});

test('el ranking de altcoins va en vivo y con los decimales de cada precio', async ({ page }) => {
  const precios: string[] = [];
  page.on('request', (r) => r.url().includes('/api/precios') && precios.push(r.url()));
  const errores = await abrir(page, '/?vista=ciclos&sub=altseason');
  const ranking = page.locator('details').filter({ hasText: 'Ranking de altcoins' }).first();
  await expect(ranking.getByText('Precios en vivo de OKX')).toBeVisible({ timeout: 10_000 });
  // Se piden al mismo exchange del que salen las velas.
  expect(precios.some((u) => u.includes('ex=okx'))).toBe(true);
  // XRP vale ~2,47 $: con cuatro decimales, no redondeado a «2 €».
  await expect(ranking.getByText(/^\d,\d{4}\s?€$/).first()).toBeVisible();
  expect(errores).toEqual([]);
});

test('las fuentes salen de la propia web, nunca de Google', async ({ page }) => {
  const google: string[] = [];
  const fuentes: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (/googleapis|gstatic/.test(u.hostname)) google.push(r.url());
    if (u.pathname.endsWith('.woff2')) fuentes.push(u.origin);
  });
  const errores = await abrir(page, '/');
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('700 16px "Inter Variable"'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('800 32px "JetBrains Mono Variable"'))).toBe(true);
  expect(fuentes.length).toBeGreaterThan(0);
  expect(new Set(fuentes)).toEqual(new Set([new URL(page.url()).origin]));
  expect(google).toEqual([]);
  expect(errores).toEqual([]);
});

test('sin servidor enseña el aviso de error, no una pantalla en blanco', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.route(/binance\.com|okx\.com|bybit\.com/, (r) => r.abort());
  await page.route('**/api/**', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"ok":false,"data":null,"meta":{"generatedAt":"","sources":[]},"error":"caído"}' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: /reintentar/i }).first()).toBeVisible({ timeout: 15_000 });
  expect(errores).toEqual([]);
});

test('si una fuente falla, su cuadro sigue con su título, «No disponible» y se puede plegar', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.route(/binance\.com|okx\.com|bybit\.com/, (r) => r.abort());
  await route(page);
  // Las rutas añadidas después mandan: estas fuentes, caídas.
  await page.route(/\/api\/(network|onchain|historial)/, (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"data":null,"meta":{"generatedAt":"","sources":[]},"error":"caída"}' }),
  );
  for (const [url, titulos] of [
    ['/?vista=analisis&sub=onchain', ['Red Bitcoin', 'Métricas on-chain']],
    ['/?vista=temperatura', ['La fase del ciclo, día a día']],
  ] as const) {
    await page.goto(url);
    for (const titulo of titulos) {
      const cuadro = page.locator('details').filter({ has: page.locator('[data-titulo]', { hasText: titulo }) }).first();
      await cuadro.scrollIntoViewIfNeeded({ timeout: 15_000 });
      await expect(cuadro, titulo).toContainText('No disponible');
      await expect(cuadro.getByRole('button', { name: 'Reintentar' }), titulo).toBeVisible();
    }
  }
  expect(errores).toEqual([]);
});

test('sin conexión abre con los datos guardados y lo dice', async ({ page }) => {
  await abrir(page, '/');
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  // Espera a que se guarden.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ciclos-datos-v2')?.length ?? 0)).toBeGreaterThan(100);

  // Como si el último uso hubiera sido hace 2 horas: así la app los da por
  // viejos y trata de renovarlos (con datos de hace segundos, ni lo intenta).
  await page.evaluate(() => {
    const guardado = JSON.parse(localStorage.getItem('ciclos-datos-v2')!) as { items: { at: number }[] };
    for (const g of guardado.items) g.at -= 2 * 3_600_000;
    localStorage.setItem('ciclos-datos-v2', JSON.stringify(guardado));
  });
  await page.unroute('**/api/**');
  await page.route('**/api/**', (r) => r.abort());
  await page.reload();
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  await expect(page.getByText(/Sin conexión: estás viendo los datos guardados/)).toBeVisible({ timeout: 15_000 });
});

test('el gráfico de fases no repite años ni meses en el eje', async ({ page }) => {
  await abrir(page, '/?vista=temperatura');
  const card = page.locator('details').filter({ hasText: 'La fase del ciclo, día a día' }).first();
  await card.scrollIntoViewIfNeeded();
  for (const rango of ['Desde 2018', '1 año', '90 d']) {
    await card.getByRole('button', { name: rango }).click();
    const marcas = await card.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value').allTextContents();
    expect(marcas.length).toBeGreaterThan(1);
    expect(new Set(marcas).size).toBe(marcas.length);
    if (rango === 'Desde 2018') {
      // Todos los años, seguidos, sin saltarse ninguno.
      const años = marcas.map(Number);
      expect(años).toEqual(años.map((_, i) => años[0]! + i));
    }
  }
});

test('al tocar una tarjeta del entorno macro se abre su histórico', async ({ page }) => {
  const errores = await abrir(page, '/?vista=analisis&sub=macro', 'light');
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ficha = page.getByRole('button', { name: /^PIB real:/ });
  // El tablero se monta al acercarse: se baja hasta que aparece.
  await expect(async () => {
    await page.mouse.wheel(0, 900);
    await expect(ficha).toBeAttached({ timeout: 500 });
  }).toPass({ timeout: 20_000 });
  // Los indicadores nuevos, cada uno en su tarjeta.
  for (const n of ['IPC subyacente', 'Inflación PCE subyacente', 'Precios de producción (PPI)', 'Nóminas no agrícolas', 'Salarios por hora']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${esc(n)}:`) })).toBeAttached();
  }
  await sinDesbordar(page);

  await ficha.click();
  const ventana = page.getByRole('dialog', { name: 'PIB real' });
  await expect(ventana).toBeVisible();
  await expect(ventana.locator('.recharts-area-curve')).toBeVisible();
  await expect(ventana.getByText('Máximo')).toBeVisible();
  for (const rango of ['1 año', '5 años', '15 años']) {
    await ventana.getByRole('button', { name: rango, exact: true }).click();
    const marcas = await ventana.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value').allTextContents();
    expect(marcas.length).toBeGreaterThan(1);
    expect(new Set(marcas).size).toBe(marcas.length);
  }
  await sinDesbordar(page);

  // Con el precio de BTC encima, en su propio eje.
  await ventana.getByRole('button', { name: 'Comparar con BTC' }).click();
  await expect(ventana.getByRole('button', { name: 'Comparar con BTC' })).toHaveAttribute('aria-pressed', 'true');
  await expect(ventana.locator('.recharts-line-curve')).toBeVisible();
  await expect(ventana.getByText('Precio de BTC (eje derecho, escala logarítmica)')).toBeVisible();
  await sinDesbordar(page);

  await page.keyboard.press('Escape');
  await expect(ventana).toBeHidden();
  await expect(ficha).toBeFocused();
  expect(errores).toEqual([]);
});

test('Análisis va en tres subapartados, y Inicio lleva al entorno macro', async ({ page }) => {
  const errores = await abrir(page, '/?vista=analisis');
  const nav = page.getByRole('navigation', { name: 'Apartados de Análisis' });
  await expect(nav.getByRole('button', { name: 'Mercado' })).toHaveAttribute('aria-pressed', 'true');
  await nav.getByRole('button', { name: 'On-chain' }).click();
  await expect(page).toHaveURL(/vista=analisis&sub=onchain/);
  await expect(page.getByText('Divergencia on-chain').first()).toBeVisible();
  await nav.getByRole('button', { name: 'Macro' }).click();
  await expect(page).toHaveURL(/sub=macro/);
  await expect(page.locator('#entorno-macro')).toBeAttached({ timeout: 15_000 });

  // Desde Inicio, la tarjeta del entorno macro lleva a su tablero.
  await page.goto('/');
  const verMacro = page.getByRole('link', { name: 'Ver entorno macro' });
  for (let i = 0; i < 10 && !(await verMacro.count()); i++) await page.mouse.wheel(0, 900);
  await expect(page.getByRole('img', { name: /a favor, .* neutrales y .* en contra de \d+ indicadores/ })).toBeVisible();
  await verMacro.click();
  await expect(page).toHaveURL(/vista=analisis&sub=macro/);
  await expect(page.locator('#entorno-macro')).toBeAttached({ timeout: 15_000 });

  // Un enlace con ancla abre el subapartado donde está.
  await page.goto('/?vista=analisis#entorno-macro');
  await expect(nav.getByRole('button', { name: 'Macro' })).toHaveAttribute('aria-pressed', 'true');
  expect(errores).toEqual([]);
});

test('Atalaya AI: Inicio enseña el análisis del día y lleva al completo, en Análisis', async ({ page }) => {
  const errores = await abrir(page, '/');
  const inicio = page.getByRole('heading', { name: 'Atalaya AI' });
  await expect(inicio).toBeVisible();
  await expect(page.getByText('Bitcoin rebota con el miedo todavía en extremos')).toBeVisible();
  // El tono del día y lo primero que vigilar, ya en Inicio.
  const tarjeta = page.locator('.atalaya');
  await expect(tarjeta.getByText('Prudente')).toBeVisible();
  await expect(tarjeta.getByText('Si el sentimiento sale del miedo extremo.')).toBeVisible();
  await page.getByRole('link', { name: 'Leer el análisis completo' }).click();
  await expect(page).toHaveURL(/vista=analisis/);
  const cuadro = page.locator('#atalaya-ai');
  await expect(cuadro).toBeAttached({ timeout: 15_000 });
  await expect(cuadro.getByRole('img', { name: 'Lectura del día: Prudente' })).toBeVisible();
  await expect(cuadro.getByText('Qué vigilar')).toBeVisible();
  await expect(cuadro.getByText(/Escrito por DeepSeek V4 Pro/)).toBeVisible();
  await expect(cuadro.getByText(/no es una recomendación de inversión/)).toBeVisible();
  expect(errores).toEqual([]);
});

test('Atalaya AI: sin la clave de DeepSeek en el servidor, no sale', async ({ page }) => {
  const errores = await abrir(page, '/');
  await page.route('**/api/atalaya', (r) => r.fulfill({ json: { ...atalaya, data: { configured: false, analisis: null } } }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Temperatura del mercado' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Atalaya AI' })).toHaveCount(0);
  await page.goto('/?vista=analisis');
  await expect(page.getByText('Presión del mercado').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#atalaya-ai')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('en Ajustes, Información va al final y cerrada, con sus apartados por temas y cerrados', async ({ page }) => {
  const errores = await abrir(page, '/?vista=ajustes');
  const info = page.locator('details').filter({ has: page.locator('summary [data-titulo]', { hasText: 'Información' }) }).first();
  await expect(info).toBeAttached({ timeout: 15_000 });
  expect(await info.evaluate((d: HTMLDetailsElement) => d.open)).toBe(false);
  const titulos = await page.locator('#view-content [data-titulo]').allTextContents();
  expect(titulos[titulos.length - 1]?.trim()).toBe('Información');

  await info.locator('summary').first().click();
  await expect(info.locator('[data-tema]')).toHaveCount(5);
  expect(await info.locator('details').count()).toBe(13);
  expect(await info.locator('details[open]').count()).toBe(0);

  // Contacto: cartera y correo nuevos.
  await expect(page.getByRole('link', { name: /^Cartera/ })).toHaveAttribute('href', 'https://cartera.cryptoatalaya.com/');
  await expect(page.getByRole('link', { name: /^Correo/ })).toHaveAttribute('href', 'mailto:cryptoatalaya@gmail.com');
  await sinDesbordar(page);
  expect(errores).toEqual([]);
});

test('el desglose del score va de más a menos peso nominal', async ({ page }) => {
  await abrir(page, '/?vista=temperatura');
  const filas = page.locator('details').filter({ hasText: 'Desglose por bloques' }).first().locator('details[data-peso-nominal]');
  await expect(filas.first()).toBeVisible();
  // Compactas: cerradas de serie, con la barra de riesgo y la nota a la vista.
  expect(await filas.evaluateAll((fs) => fs.filter((f) => (f as HTMLDetailsElement).open).length)).toBe(0);
  await filas.first().locator('summary').click();
  await expect(filas.first()).toContainText('nominal');
  const nominal = (await filas.evaluateAll((fs) => fs.map((f) => Number((f as HTMLElement).dataset.pesoNominal))))
    .filter(Number.isFinite);
  expect(nominal.length).toBeGreaterThan(1);
  expect(nominal).toEqual([...nominal].sort((a, b) => b - a));
});

test('la amplitud enseña varios años y las altseasons anteriores', async ({ page }) => {
  const errores = await abrir(page, '/?vista=ciclos&sub=altseason');
  const card = page.locator('details').filter({ hasText: 'Evolución de la amplitud' }).first();
  await expect(card.getByText(/Altseasons desde 2017/)).toBeVisible();
  // Solo los máximos de ciclo: con los datos de ejemplo, enero de 2018 y enero de 2022.
  await expect(card.locator('li').filter({ hasText: 'máximo el' })).toHaveCount(2);
  const años = (await card.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value').allTextContents()).map(Number);
  expect(años.length).toBeGreaterThan(5);
  expect(años).toEqual(años.map((_, i) => años[0]! + i));
  expect(errores).toEqual([]);
});

test('todos los cuadros abren desplegados de serie, menos los de Ajustes', async ({ page }) => {
  for (const url of ['/', '/?vista=ciclos', '/?vista=ciclos&sub=altseason', '/?vista=temperatura', '/?vista=analisis', '/?vista=analisis&sub=onchain', '/?vista=analisis&sub=macro']) {
    await abrir(page, url);
    // Inicio no tiene cuadros plegables; el resto, al menos uno.
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await page.waitForTimeout(1500);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(500);
    // Los cuadros (su <details> va justo dentro de la tarjeta); lo de dentro
    // (las filas del desglose, los componentes del Altseason) puede ir cerrado.
    const cerrados = await page.locator('#view-content .liquid-card > details:not([open]) > summary').allTextContents();
    expect(cerrados, `Plegados en ${url}`).toEqual([]);
  }
});


test('fuera de Inicio, todos los cuadros se pueden plegar', async ({ page }) => {
  for (const url of ['/?vista=ciclos', '/?vista=ciclos&sub=altseason', '/?vista=temperatura', '/?vista=analisis', '/?vista=analisis&sub=onchain', '/?vista=analisis&sub=macro', '/?vista=ajustes']) {
    await abrir(page, url);
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await page.waitForTimeout(1500);
    // Recorre la pantalla entera: así se montan también los cuadros diferidos.
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(500);
    const sueltos = await page.evaluate(() =>
      [...document.querySelectorAll('#view-content .liquid-card, #view-content .glass, #view-content .glass-strong')]
        // Un cuadro plegable lleva su <details> justo dentro; lo que va dentro
        // de uno ya se pliega con él.
        .filter((c) => !(c.firstElementChild instanceof HTMLDetailsElement) && !c.parentElement?.closest('details'))
        .map((c) => c.textContent?.trim().slice(0, 60)),
    );
    expect(sueltos, `Cuadros sin plegar en ${url}`).toEqual([]);
  }
});

test('las categorías de altcoins se ordenan por mediana y cambian con el periodo', async ({ page }) => {
  const errores = await abrir(page, '/?vista=ciclos&sub=altseason');
  const card = page.locator('details').filter({ hasText: 'Categorías en cabeza' }).first();
  await card.scrollIntoViewIfNeeded();
  // Con los datos de ejemplo, IA en cabeza en 7 días; los memes no, aunque WIF se dispare.
  await expect(card.getByText(/Predomina\s+Inteligencia artificial/)).toBeVisible();
  await card.getByRole('button', { name: 'Máx', exact: true }).click();
  await expect(card.getByText(/desde su máximo histórico/).first()).toBeVisible();
  expect(errores).toEqual([]);
});

/**
 * WebSocket de Binance simulado: un precio nuevo cada 200 ms. `pasos` se
 * recorre en bucle y cada paso se suma al precio anterior.
 */
async function binanceSimulado(page: Page, pasos: number[]) {
  await page.addInitScript((pasos: number[]) => {
    class FakeWS extends EventTarget {
      t?: ReturnType<typeof setInterval>;
      readyState = 0;
      onopen?: (e: Event) => void;
      onmessage?: (e: MessageEvent) => void;
      constructor() {
        super();
        setTimeout(() => {
          this.readyState = 1;
          const e = new Event('open');
          this.onopen?.(e);
          this.dispatchEvent(e);
          let p = 78_000;
          let i = 0;
          this.t = setInterval(() => {
            p += pasos[i++ % pasos.length]!;
            const data = { stream: 'btcusdt@ticker', data: { c: p.toFixed(2), P: '1.2', h: '79000', l: '77000', q: '1', C: Date.now() } };
            const m = new MessageEvent('message', { data: JSON.stringify(data) });
            this.onmessage?.(m);
            this.dispatchEvent(m);
          }, 200);
        }, 50);
      }
      send() {}
      close() {
        clearInterval(this.t);
      }
    }
    (window as unknown as { WebSocket: unknown }).WebSocket = Object.assign(FakeWS, { OPEN: 1 });
  }, pasos);
}

test('el precio de Inicio se mueve en vivo con cada tick', async ({ page }) => {
  await binanceSimulado(page, [37]);
  const errores = await abrir(page, '/');
  const precio = page.locator('[data-precio]').first();
  // La etiqueta del precio, no la de la barra de arriba (que también dice «En vivo»).
  await expect(page.locator('main').getByText('En vivo').first()).toBeVisible();
  const antes = await precio.textContent();
  await expect.poll(() => precio.textContent(), { timeout: 5_000 }).not.toBe(antes);
  // Sube de verdad: se pinta de verde.
  await expect(precio).toHaveClass(/text-bull/);
  expect(errores).toEqual([]);
});

test('el precio de Inicio no cambia de color si la cifra visible no se mueve', async ({ page }) => {
  // Solo céntimos arriba y abajo: la cifra redondeada no cambia.
  await binanceSimulado(page, [0.03, -0.03]);
  const errores = await abrir(page, '/');
  const precio = page.locator('[data-precio]').first();
  // La etiqueta del precio, no la de la barra de arriba (que también dice «En vivo»).
  await expect(page.locator('main').getByText('En vivo').first()).toBeVisible();
  // El paso del precio del servidor al del socket sí es un cambio visible.
  await page.waitForTimeout(2_000);
  const texto = await precio.textContent();
  const clases: string[] = [];
  for (let i = 0; i < 15; i++) {
    clases.push((await precio.getAttribute('class')) ?? '');
    await page.waitForTimeout(200);
  }
  expect(await precio.textContent()).toBe(texto);
  expect(clases.filter((c) => /text-bull|text-bear/.test(c))).toEqual([]);
  expect(errores).toEqual([]);
});

test('si la app no llega a arrancar, lo dice y ofrece repararla en vez de dejar solo el fondo', async ({ page }) => {
  await route(page);
  // El código de la app no carga (como si el navegador lo tuviera estropeado).
  await page.route(/\/(assets\/index-[^/]+\.js|src\/main\.tsx)$/, (r) => r.abort());
  await page.goto('/');
  const aviso = page.getByRole('alert').filter({ hasText: 'La app no ha arrancado' });
  await expect(aviso).toBeVisible({ timeout: 15_000 });
  await expect(aviso.getByText(/No carga: .*index-/)).toBeVisible();
  // «Reparar y recargar» borra lo guardado y vuelve a cargar, ya sin bloqueo.
  await page.unroute(/\/(assets\/index-[^/]+\.js|src\/main\.tsx)$/);
  await aviso.getByRole('button', { name: 'Reparar y recargar' }).click();
  await expect(page.locator('header')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('La app no ha arrancado')).toHaveCount(0);
});

test.describe('versión nueva publicada con la app abierta', () => {
  // Sin service worker: si no, él descarga los ficheros por su cuenta y la
  // prueba no puede simular que falta uno.
  test.use({ serviceWorkers: 'block' });

  test('si falta el fichero de una pestaña (versión nueva publicada), no se queda en blanco', async ({ page }) => {
    const errores = await abrir(page, '/');
    await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
    // Como si se hubiera publicado una versión nueva con la app abierta: el
    // fichero de la pestaña Análisis de esta versión ya no existe.
    await page.route(/\/assets\/AnalysisView-[^/]+\.js$/, (r) => r.fulfill({ status: 404, body: 'no existe' }));
    await page.getByRole('navigation').getByRole('button', { name: /Análisis/ }).first().click();
    // Recarga una vez sola; como sigue faltando, enseña el aviso con «Recargar».
    await expect(page.getByText('Hay una versión nueva de la app')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Recargar' })).toBeVisible();
    // La barra de pestañas sigue ahí: se puede volver a Inicio.
    await page.getByRole('navigation').getByRole('button', { name: /Inicio/ }).first().click();
    await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
    expect(errores.filter((e) => !/dynamically imported module|module script/i.test(e))).toEqual([]);
  });
});

test('en el móvil, deslizar hacia abajo desde arriba vuelve a pedir los datos', async ({ page }) => {
  const errores = await abrir(page, '/');
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  let pedidas = 0;
  page.on('request', (r) => r.url().includes('/api/dashboard') && pedidas++);
  // Un dedo que baja 240 px desde arriba del todo y suelta.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const el = document.querySelector('#view-content')!;
    const toque = (y: number) => new Touch({ identifier: 1, target: el, clientX: 200, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [toque(120)], bubbles: true }));
    for (let y = 130; y <= 360; y += 20) el.dispatchEvent(new TouchEvent('touchmove', { touches: [toque(y)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [toque(360)], bubbles: true }));
  });
  await expect(page.locator('[data-deslizar] svg')).toHaveClass(/animate-spin/);
  await expect.poll(() => pedidas, { timeout: 10_000 }).toBeGreaterThan(0);
  // Sin recargar la página: lo dibujado sigue ahí.
  await expect(page.getByText('Fase estimada del ciclo')).toBeVisible();
  expect(errores).toEqual([]);
});
