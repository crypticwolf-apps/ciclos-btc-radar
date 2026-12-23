import { expect, test, type Page } from '@playwright/test';
// @ts-expect-error — módulo JS de datos de ejemplo, sin tipos.
import { historial, route } from './fixtures.mjs';

// =============================================================================
// Escritorio (desde 1024 px): todo en una sola hoja, sin pestañas ni
// subpestañas, sin repetir ningún cuadro y cada uno en su zona (la de las
// pestañas del móvil), siempre desplegado y fijo, repartida en columnas por la
// altura real de cada cuadro y con cada zona cuadrada (layout/Columnas). El menú
// de la barra superior baja a cada zona, «Inicio» sube arriba y Ajustes se abre
// en un panel. El móvil lo prueban las demás pruebas, con un Pixel 7, y no cambia.
// =============================================================================

test.use({ viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

async function abrir(page: Page, url = '/') {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.route(/binance\.com|okx\.com|bybit\.com/, (r) => r.abort());
  await route(page);
  await page.goto(url);
  await expect(page.locator('header nav[aria-label="Navegación principal"]')).toBeVisible();
  return errores;
}

/** Recorre la hoja entera y espera a que no quede ningún cuadro cargando. */
async function cargarTodo(page: Page) {
  await expect(page.locator('#zona-analisis')).toBeAttached({ timeout: 15_000 });
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.locator('#view-content .skeleton').count(), { timeout: 15_000 }).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Los títulos de todos los cuadros de la hoja. */
function titulos(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll('#view-content [data-titulo]')].map((t) => t.textContent?.trim() ?? ''));
}

/** Lo que se puede plegar (no debe haber nada en escritorio) y los cuadros sin título. */
function plegables(page: Page, donde: string) {
  return page.evaluate((donde) => {
    const raiz = document.querySelector(donde)!;
    return {
      plegables: raiz.querySelectorAll('details, summary').length,
      sinTitulo: [...raiz.querySelectorAll('.liquid-card')]
        .filter((c) => !c.querySelector('[data-titulo]'))
        .map((c) => c.textContent?.trim().slice(0, 60)),
    };
  }, donde);
}

/** Textos cortados con «…» (el titular de Atalaya AI en la franja, en una línea, sí puede). */
function cortados(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#view-content *')]
      .filter((e) => {
        const c = getComputedStyle(e);
        return c.textOverflow === 'ellipsis' && c.overflowX === 'hidden' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && !e.closest('.atalaya-linea');
      })
      .map((e) => e.textContent?.trim().slice(0, 50)),
  );
}

/** Pares de cuadros de una misma caja de columnas que se pisan. */
function solapes(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const caja of new Set([...document.querySelectorAll<HTMLElement>('[data-clave]')].map((e) => e.parentElement!))) {
      const hs = [...caja.children].map((c) => ({ k: (c as HTMLElement).dataset.clave, r: c.getBoundingClientRect() }));
      for (let i = 0; i < hs.length; i++) {
        for (let j = i + 1; j < hs.length; j++) {
          const a = hs[i]!.r;
          const b = hs[j]!.r;
          if (a.height < 1 || b.height < 1) continue;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${hs[i]!.k}/${hs[j]!.k}`);
        }
      }
    }
    return out;
  });
}

test('sin pestañas: el menú de la barra baja a cada zona y se marca solo; «Inicio» solo sube arriba', async ({ page }) => {
  const errores = await abrir(page);
  const barra = page.locator('header nav[aria-label="Navegación principal"]');
  // Ni el menú del móvil, ni las subpestañas de Ciclos, ni el botón de plegar.
  await expect(page.locator('nav[aria-label="Navegación principal"]:not(header nav)')).toBeHidden();
  await expect(page.locator('nav[aria-label="Apartados de Ciclos"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Plegar|Desplegar) todos los cuadros$/ })).toBeHidden();
  // Arriba del todo, «Inicio»; la hoja empieza por Ciclos.
  await expect(barra.getByRole('button', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#zona-inicio')).toHaveCount(0);

  await barra.getByRole('button', { name: 'Temperatura' }).click();
  await expect(page).toHaveURL(/vista=temperatura/);
  await expect(barra.getByRole('button', { name: 'Temperatura' })).toHaveAttribute('aria-current', 'page');
  // La zona queda arriba, justo bajo la barra (que sigue fija).
  await expect.poll(() => page.locator('#zona-temperatura').evaluate((e) => Math.round(e.getBoundingClientRect().top)), { timeout: 5000 }).toBeLessThan(120);
  await expect.poll(() => page.locator('header').evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBe(0);

  // Bajando a mano hasta Análisis, el menú lo marca solo.
  await page.mouse.wheel(0, 10);
  await page.locator('#zona-analisis').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await expect(barra.getByRole('button', { name: 'Análisis' })).toHaveAttribute('aria-current', 'page');
  await barra.getByRole('button', { name: 'Inicio' }).click();
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 5000 }).toBe(0);
  await expect(barra.getByRole('button', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
  expect(errores).toEqual([]);
});

test('el titular de Atalaya AI va al pie de la franja de resumen y lleva a su cuadro', async ({ page }) => {
  const errores = await abrir(page);
  const franja = page.getByRole('navigation', { name: 'Resumen del mercado' });
  const linea = franja.getByRole('link', { name: /Atalaya AI.*Bitcoin rebota con el miedo todavía en extremos.*Prudente/ });
  await expect(linea).toBeInViewport();
  await linea.click();
  const cuadro = page.locator('#atalaya-ai');
  // Justo bajo la barra, que sigue fija.
  await expect.poll(() => cuadro.evaluate((e) => Math.round(e.getBoundingClientRect().top)).catch(() => 9999), { timeout: 15_000 }).toBeLessThan(120);
  await expect(cuadro.getByRole('img', { name: 'Lectura del día: Prudente' })).toBeInViewport();
  expect(errores).toEqual([]);
});

test('Ajustes no está en la hoja: se abre en un panel y se cierra con Esc', async ({ page }) => {
  const errores = await abrir(page);
  await cargarTodo(page);
  const enHoja = await titulos(page);
  for (const t of ['Ajustes', 'Alertas', 'Información']) expect(enHoja.some((x) => x.startsWith(t)), t).toBe(false);

  await page.locator('header').getByRole('button', { name: 'Ajustes' }).click();
  const panel = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-titulo]', { hasText: 'Información' })).toBeVisible();
  // Dentro, como en la hoja, todo desplegado y fijo… menos Información, que va
  // al final y cerrada, con sus apartados también cerrados: es texto de consulta.
  const ajustes = await page.evaluate(() => {
    const panel = document.querySelector('[role="dialog"]')!;
    const tarjetas = [...panel.querySelectorAll('.liquid-card')];
    const info = tarjetas.find((c) => c.querySelector('[data-titulo]')?.textContent?.trim() === 'Información');
    return {
      ultima: !!info && tarjetas[tarjetas.length - 1] === info,
      plegablesFuera: [...panel.querySelectorAll('details, summary')].filter((e) => !info?.contains(e)).length,
      infoAbierta: info?.querySelector('details')?.open ?? null,
      apartados: info?.querySelectorAll('details details').length ?? 0,
      apartadosAbiertos: info?.querySelectorAll('details details[open]').length ?? 0,
      sinTitulo: tarjetas.filter((c) => !c.querySelector('[data-titulo]')).map((c) => c.textContent?.trim().slice(0, 60)),
    };
  });
  expect(ajustes).toEqual({ ultima: true, plegablesFuera: 0, infoAbierta: false, apartados: 13, apartadosAbiertos: 0, sinTitulo: [] });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // Un enlace a Ajustes lo abre directamente.
  await page.goto('/?vista=ajustes');
  await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click();
  await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeHidden();
  expect(errores).toEqual([]);
});

test('en 1920 × 1080: cada cuadro en su zona, una sola vez, sin pisarse y con cada zona cuadrada', async ({ page }) => {
  const errores = await abrir(page);
  await cargarTodo(page);

  const todos = (await titulos(page)).filter(Boolean);
  const repetidos = todos.filter((t, i) => todos.indexOf(t) !== i);
  expect(repetidos, 'cuadros repetidos').toEqual([]);

  // Cada uno en su sitio, el de las pestañas del móvil.
  const zonaDe = (titulo: string) =>
    page.evaluate((titulo) => {
      const t = [...document.querySelectorAll('#view-content [data-titulo]')].find((e) => e.textContent?.trim().startsWith(titulo));
      return t?.closest('section[id^="zona-"]')?.id ?? null;
    }, titulo);
  const sitio: [string, string][] = [
    ['Precio de Bitcoin', 'zona-ciclos'],
    ['Los ciclos de Bitcoin', 'zona-ciclos'],
    ['Fase actual', 'zona-ciclos'],
    ['Altseason Score', 'zona-ciclos'],
    ['Dónde está cada ciclo', 'zona-ciclos'],
    ['Ranking de altcoins', 'zona-ciclos'],
    ['Temperatura del mercado', 'zona-temperatura'],
    ['Desglose por bloques', 'zona-temperatura'],
    ['Miedo y codicia', 'zona-analisis'],
    ['Presión del mercado', 'zona-analisis'],
  ];
  for (const [titulo, zona] of sitio) expect(await zonaDe(titulo), titulo).toBe(zona);

  // En Ciclos, dos bloques seguidos, sin mezclarse: el ciclo de Bitcoin (con la
  // comparativa) entero arriba y el Altseason, con su título, debajo.
  const bloques = await page.evaluate(() => {
    const abajo = (e: Element) => e.getBoundingClientRect().bottom + scrollY;
    const arriba = (e: Element) => e.getBoundingClientRect().top + scrollY;
    const ciclos = [...document.querySelectorAll('#zona-ciclos [data-clave]')];
    const btc = ciclos.filter((e) => !e.closest('#zona-altseason'));
    const alt = ciclos.filter((e) => e.closest('#zona-altseason'));
    return {
      btc: btc.map((e) => (e as HTMLElement).dataset.clave),
      alt: alt.map((e) => (e as HTMLElement).dataset.clave),
      enOrden: Math.max(...btc.map(abajo)) < Math.min(...alt.map(arriba)),
    };
  });
  expect(bloques.btc).toEqual(expect.arrayContaining(['precio', 'fase', 'donde', 'mismo-punto']));
  expect(bloques.alt).toEqual(expect.arrayContaining(['altseason', 'categorias', 'ranking']));
  expect(bloques.enOrden, 'el bloque de Bitcoin va entero encima del de Altseason').toBe(true);

  // Análisis, en tres bloques como las subpestañas del móvil, en ese orden.
  const bloqueDe = (titulo: string) =>
    page.evaluate((titulo) => {
      const t = [...document.querySelectorAll('#zona-analisis [data-titulo]')].find((e) => e.textContent?.trim().startsWith(titulo));
      return t?.closest('[id^="zona-mercado"], [id^="zona-onchain"], [id^="zona-macro"]')?.id ?? null;
    }, titulo);
  expect(await bloqueDe('Miedo y codicia')).toBe('zona-mercado');
  expect(await bloqueDe('Red Bitcoin')).toBe('zona-onchain');
  expect(await bloqueDe('Liquidez en stablecoins')).toBe('zona-onchain');
  expect(await bloqueDe('Entorno macro')).toBe('zona-macro');
  const orden = await page.evaluate(() =>
    ['zona-mercado', 'zona-onchain', 'zona-macro'].map((id) => document.getElementById(id)!.getBoundingClientRect().top),
  );
  expect(orden).toEqual([...orden].sort((a, b) => a - b));


  // Ningún cuadro pisa a otro (se mira varias veces: los datos en vivo cambian alturas).
  for (let i = 0; i < 3; i++) {
    expect(await solapes(page)).toEqual([]);
    await page.waitForTimeout(400);
  }

  // Tres columnas en el ciclo de Bitcoin (el Altseason va limitado a dos), y en
  // cada zona todas acaban a la misma altura: sin huecos.
  const columnas = await page.locator('#zona-ciclos [data-clave]').evaluateAll((els) => new Set(els.filter((e) => !e.closest('#zona-altseason') && e.getBoundingClientRect().width < 1000).map((e) => Math.round(e.getBoundingClientRect().left))).size);
  expect(columnas).toBe(3);
  const desiguales = await page.evaluate(() => {
    const out: string[] = [];
    for (const caja of new Set([...document.querySelectorAll<HTMLElement>('[data-clave]')].map((e) => e.parentElement!))) {
      const cb = caja.getBoundingClientRect();
      // Por tramos: lo que hay entre un cuadro a todo el ancho y el siguiente.
      const hijos = [...caja.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height >= 1);
      const anchos = hijos.filter((r) => r.width > cb.width - 2).map((r) => r.top);
      const cortes = [-Infinity, ...anchos, Infinity];
      for (let k = 0; k < cortes.length - 1; k++) {
        const fondos = new Map<number, number>();
        for (const r of hijos) {
          if (r.width > cb.width - 2 || r.top < cortes[k]! || r.top >= cortes[k + 1]!) continue;
          const x = Math.round(r.left);
          fondos.set(x, Math.max(fondos.get(x) ?? 0, Math.round(r.bottom)));
        }
        const f = [...fondos.values()];
        if (f.length > 1 && Math.max(...f) - Math.min(...f) > 2) out.push(`${caja.closest('section')?.id}: ${f.join('/')}`);
      }
    }
    return out;
  });
  expect(desiguales, 'columnas que no acaban a la misma altura').toEqual([]);
  expect(errores).toEqual([]);
});

test('los enlaces a una pestaña bajan a su zona de la hoja', async ({ page }) => {
  for (const [url, id] of [['/?vista=temperatura', 'zona-temperatura'], ['/?vista=ciclos&sub=altseason', 'zona-altseason'], ['/?vista=analisis#miedo-codicia', 'miedo-codicia']] as const) {
    const errores = await abrir(page, url);
    // Arriba del todo o, si el destino va casi al final de la hoja (no se
    // puede bajar más que el final de la página), a la vista con la página al final.
    await expect
      .poll(
        () =>
          page.locator(`#${id}`).evaluate((e) => {
            const top = Math.round(e.getBoundingClientRect().top);
            const alFinal = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
            return top < 140 || (alFinal && top < innerHeight - 120) ? 'a la vista' : top;
          }),
        { timeout: 25_000 },
      )
      .toBe('a la vista');
    expect(errores, url).toEqual([]);
  }
});

for (const ancho of [1024, 1280, 1920]) {
  test(`a ${ancho} px nada se sale a lo ancho y todo va desplegado y fijo`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const errores = await abrir(page);
    await cargarTodo(page);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra, 'se sale a lo ancho').toBeLessThanOrEqual(0);
    expect(await plegables(page, '#view-content')).toEqual({ plegables: 0, sinTitulo: [] });
    expect(await cortados(page), 'textos cortados').toEqual([]);
    expect(await solapes(page)).toEqual([]);
    expect(errores).toEqual([]);
  });
}

test('sin Redis, la evolución de la temperatura sale reconstruida día a día', async ({ page }) => {
  const errores = await abrir(page);
  // Como en producción: nada guardado, pero el servidor la reconstruye.
  await page.route('**/api/historial', (r) =>
    r.fulfill({ json: { ...historial, data: { ...historial.data, configured: false, days: [] } } }),
  );
  await page.reload();
  await cargarTodo(page);
  const zona = page.locator('#zona-temperatura');
  await expect(zona.getByText('Evolución de la temperatura')).toBeVisible();
  await expect(zona.getByText(/^Día a día desde el /)).toBeVisible();
  // Con dos años de días, el periodo se elige.
  await expect(zona.getByRole('button', { name: '2 años', exact: true })).toBeVisible();
  expect(errores).toEqual([]);
});

test('sin histórico guardado ni reconstruido, la temperatura cuadra sin huecos', async ({ page }) => {
  const errores = await abrir(page);
  // Si la reconstrucción también falla: el histórico de la fase sí, el de la temperatura no.
  await page.route('**/api/historial', (r) =>
    r.fulfill({ json: { ...historial, data: { ...historial.data, configured: false, days: [], temperatura: null } } }),
  );
  await page.reload();
  await cargarTodo(page);
  const temp = await page.evaluate(() => ({
    claves: [...document.querySelectorAll('#zona-temperatura [data-clave]')].map((e) => (e as HTMLElement).dataset.clave),
    vacios: [...document.querySelectorAll('#zona-temperatura [data-clave]')].filter((e) => e.getBoundingClientRect().height < 20).length,
    huecos: [...document.querySelectorAll('#zona-temperatura [data-hueco]')].map((e) => (e as HTMLElement).dataset.hueco),
  }));
  expect(temp.claves).not.toContain('evolucion');
  expect(temp.vacios).toBe(0);
  expect(temp.huecos).toEqual([]);
  expect(errores).toEqual([]);
});
