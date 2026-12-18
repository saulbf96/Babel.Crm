import { expect, sinCarpeta, type Page } from './base';

// Ayudas para revisar que NADA truene sin que se note (14/12/2026):
// errores de JavaScript, errores en la consola, respuestas 500 de la API y pantallas que se salen de lo ancho.

/**
 * Empieza a anotar todo lo que salga mal en la página: errores de JavaScript, errores de consola y
 * respuestas 500+ de la API. Regresa la lista (se va llenando sola).
 */
export function vigilarErrores(page: Page): string[] {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(`Error de JavaScript: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const texto = m.text();
    // "Failed to load resource" sale por cualquier 4xx (p. ej. 400 de una regla de negocio): los códigos se revisan aparte.
    if (/Failed to load resource|favicon/i.test(texto)) return;
    errores.push(`Consola: ${texto}`);
  });
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 500) {
      errores.push(`La API respondió ${r.status()}: ${r.request().method()} ${new URL(r.url()).pathname}`);
    }
  });
  return errores;
}

/** Falla (sin detener la prueba) si se anotó algún error; `donde` dice en qué pantalla iba. */
export function sinErrores(errores: string[], donde: string): void {
  expect.soft(errores, `${donde}: ${errores.join(' | ')}`).toEqual([]);
  errores.length = 0;
}

/**
 * ¿Algo se sale de lo ancho de la pantalla (aparece barra horizontal)? Regresa null si todo cabe, o qué se sale.
 * Las tablas con su propia barra (dentro de un contenedor con scroll) sí se permiten.
 */
export async function desborde(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const ancho = window.innerWidth;
    const problemas: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > ancho + 1) problemas.push(`la página mide ${doc.scrollWidth}px y la pantalla ${ancho}px`);
    const contenido = document.querySelector('mat-sidenav-content') as HTMLElement | null;
    if (contenido && contenido.scrollWidth > contenido.clientWidth + 1) {
      problemas.push(`el contenido mide ${contenido.scrollWidth}px y cabe ${contenido.clientWidth}px`);
    }
    if (!problemas.length) return null;
    // Para encontrarlo rápido: el elemento que más se sale (fuera de tablas con su propio scroll).
    let peor = '';
    let maximo = 0;
    document.querySelectorAll('main *, form *, .contenedor *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= ancho + 1 || r.right <= maximo) return;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const estilo = getComputedStyle(p);
        if (p.scrollWidth > p.clientWidth && /(auto|scroll)/.test(estilo.overflowX) && p.tagName !== 'MAT-SIDENAV-CONTENT') return;
      }
      maximo = r.right;
      peor = `${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''}`;
    });
    if (peor) problemas.push(`lo que más se sale: <${peor}> llega a ${Math.round(maximo)}px`);
    return problemas.join('; ');
  });
}

/** El elemento se ve COMPLETO dentro de la pantalla (no cortado a la derecha ni a la izquierda). */
export async function dentroDeLaPantalla(page: Page, selector: ReturnType<Page['locator']>, nombre: string): Promise<void> {
  await expect(selector, `${nombre} no se ve`).toBeVisible();
  const caja = await selector.boundingBox();
  const ancho = page.viewportSize()!.width;
  expect.soft(caja && caja.x >= -1 && caja.x + caja.width <= ancho + 1, `${nombre} se sale de la pantalla (${JSON.stringify(caja)}, ancho ${ancho})`).toBeTruthy();
}

/**
 * Las direcciones del menú lateral del usuario de la sesión (abre todos los grupos) y las pestañas de cada pantalla. Solo las que SÍ puede usar:
 * pegar la dirección de algo sin permiso le cierra la sesión.
 */
export async function rutasDelMenu(page: Page): Promise<string[]> {
  const menu = page.locator('mat-sidenav');
  if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Mostrar menú' }).click();
  const cerrados = menu.locator('button.grupo[aria-expanded="false"]');
  for (let i = 0; i < 20 && (await cerrados.count()) > 0; i++) await cerrados.first().click();
  const rutas = await menu.locator('a[href]').evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
  // Varias opciones del menú son UNA pantalla con pestañas arriba (Empleados: Consulta/Alta/Bajas; Carteras; Campañas):
  // se agregan las pestañas que el usuario puede ver.
  const todas = new Set(rutas.map(sinCarpeta));
  for (const ruta of rutas) {
    await page.goto(ruta);
    await page.locator('h1').first().waitFor({ timeout: 15000 }).catch(() => undefined);
    const pestanas = await page.locator('nav.pestanas-grupo a[href]')
      .evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
    pestanas.forEach((p) => todas.add(sinCarpeta(p)));
  }
  return [...todas];
}
