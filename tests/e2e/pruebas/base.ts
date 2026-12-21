// Base común de las pruebas: igual que '@playwright/test', pero respeta la CARPETA de la URL.
// En el servidor el CRM vive en https://10.80.16.6/UnoContactCrm; las pruebas escriben rutas como '/gestion' o
// '/api/sesion', que Playwright resolvería contra la raíz del sitio. Aquí se les antepone la carpeta de E2E_URL.
// En local (sin carpeta) no cambia nada.
import { test as baseTest, type Page, type APIRequestContext } from '@playwright/test';

export * from '@playwright/test';

/** Carpeta de la aplicación tomada de E2E_URL, sin barra final ('' si está en la raíz). */
export const CARPETA = new URL(process.env.E2E_URL ?? 'https://127.0.0.1').pathname.replace(/\/+$/, '');

/** '/gestion' -> '/UnoContactCrm/gestion'; deja igual las URL completas o las que ya traen la carpeta. */
export function conCarpeta(url: string): string {
  if (!CARPETA || !url.startsWith('/') || url.startsWith('//')) return url;
  if (url === CARPETA || url.startsWith(CARPETA + '/') || url.startsWith(CARPETA + '?')) return url;
  return CARPETA + url;
}

/** '/UnoContactCrm/gestion' -> '/gestion' (para comparar rutas sin importar la carpeta). */
export function sinCarpeta(ruta: string): string {
  return CARPETA && (ruta === CARPETA || ruta.startsWith(CARPETA + '/')) ? ruta.slice(CARPETA.length) || '/' : ruta;
}

let ajustado = false;
function ajustarPrototipos(pagina: Page, solicitud: APIRequestContext) {
  if (ajustado || !CARPETA) return;
  ajustado = true;
  const protoPagina = Object.getPrototypeOf(pagina) as Page;
  const goto = protoPagina.goto;
  protoPagina.goto = function (this: Page, url: string, opciones?: Parameters<Page['goto']>[1]) {
    return goto.call(this, conCarpeta(url), opciones);
  };
  // get/post/put/delete/patch/head pasan todos por fetch.
  const protoSolicitud = Object.getPrototypeOf(solicitud) as APIRequestContext;
  const fetch = protoSolicitud.fetch;
  protoSolicitud.fetch = function (this: APIRequestContext, url: Parameters<APIRequestContext['fetch']>[0], opciones?: Parameters<APIRequestContext['fetch']>[1]) {
    return fetch.call(this, typeof url === 'string' ? conCarpeta(url) : url, opciones);
  };
}

export const test = baseTest.extend<object, { _carpeta: void }>({
  _carpeta: [async ({ browser, playwright }, usar) => {
    if (CARPETA) {
      const contexto = await browser.newContext();
      const pagina = await contexto.newPage();
      const solicitud = await playwright.request.newContext();
      ajustarPrototipos(pagina, solicitud);
      await solicitud.dispose();
      await contexto.close();
    }
    await usar();
  }, { scope: 'worker', auto: true }],
});
