import { test, expect } from '@playwright/test';
import {
  abrirCuenta, admin, captura, CABECERA_CRM, cerrarCuenta, codigoApi, comentarioPrueba, elegirTelefono, entrar, entrarComo,
  guardarGestion, historial,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// Seguridad. Lo único que guarda es una gestión "Prueba Playwright…" en la cuenta de prueba y la nota rápida
// del gestor (que se deja vacía al final).

/** Una dirección de lectura de cada módulo de la API. */
const API_LECTURA = [
  '/api/sesion', '/api/catalogos', '/api/permisos/catalogo', '/api/gestion/tipos', '/api/gestion/productividad',
  '/api/gestion/cuentas?texto=1', '/api/herramientas/recesos', '/api/nota-rapida', '/api/receso-programado',
  '/api/empleados', '/api/empleados/altas', '/api/bajas', '/api/carteras', '/api/carteras/personal', '/api/promesas',
  '/api/campanas', '/api/configuracion/puestos', '/api/configuracion/perfiles', '/api/cargas', '/api/usuarios',
];

test('sin sesión, TODA la API responde 401 (no autorizado)', async ({ playwright, baseURL }) => {
  const sinSesion = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  for (const url of API_LECTURA) {
    const r = await sinSesion.get(url);
    expect(r.status(), `${url} respondió ${r.status()} sin sesión`).toBe(401);
  }
  // Y lo que modifica tampoco
  for (const [metodo, url] of [
    ['POST', '/api/gestion/cuentas/1/gestiones'], ['POST', '/api/usuarios/1/bloquear'],
    ['PUT', '/api/configuracion/perfiles/1/permisos'], ['POST', '/api/bajas/1'], ['DELETE', '/api/configuracion/puestos/1'],
  ] as const) {
    const r = await sinSesion.fetch(url, { method: metodo, data: {}, headers: CABECERA_CRM });
    expect(r.status(), `${metodo} ${url} respondió ${r.status()} sin sesión`).toBe(401);
  }
  await sinSesion.dispose();
});

test('protección CSRF: con sesión, lo que modifica sin el encabezado del CRM se rechaza', async ({ page }) => {
  await entrarComo(page, admin());
  const r = await page.request.post('/api/usuarios/1/bloquear', { failOnStatusCode: false }); // sin X-UnoContact-Crm
  expect(r.status()).toBe(400);
});

test('crear cuentas a mano por la API ya no existe (solo entran por Carga de asignaciones)', async ({ page }) => {
  await entrarComo(page, admin());
  const codigo = await codigoApi(page, 'POST', '/api/gestion/cuentas', {
    idControlLegacy: 1, numeroCuenta: 'PLAYWRIGHT-NO-DEBE-EXISTIR', nombreCliente: 'PRUEBA',
  });
  expect([404, 405]).toContain(codigo);
});

test('la cookie de sesión es segura y van los encabezados de seguridad', async ({ page }) => {
  await entrarComo(page, admin());
  const cookie = (await page.context().cookies()).find((c) => c.name === '__Host-UnoContactCrm');
  expect(cookie, 'No está la cookie de sesión').toBeTruthy();
  expect(cookie!.httpOnly).toBe(true); // JavaScript no la puede leer
  expect(cookie!.secure).toBe(true); // solo viaja por https
  expect(cookie!.sameSite).toBe('Strict'); // otro sitio no la puede usar

  const r = await page.request.get('/api/sesion');
  const h = r.headers();
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['referrer-policy']).toBe('no-referrer');
});

test('texto con código (<script>, <img onerror>) en la nota y en la gestión NO se ejecuta', async ({ page }) => {
  limpiarDatosDePrueba();
  const malicioso = `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>`;
  await entrar(page);

  // Nota rápida
  await page.getByRole('button', { name: 'Notas' }).click();
  const nota = page.getByRole('region', { name: 'Nota rápida' });
  await nota.getByRole('textbox', { name: 'Texto de la nota' }).fill(malicioso);
  await page.waitForTimeout(3000); // se guarda sola
  await page.reload();
  if ((await page.getByRole('region', { name: 'Nota rápida' }).count()) === 0) await page.getByRole('button', { name: 'Notas' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto de la nota' })).toHaveValue(malicioso);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await page.getByRole('textbox', { name: 'Texto de la nota' }).fill(''); // se deja vacía
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Cerrar nota' }).click();

  // Comentario de una gestión: se ve como texto en el historial
  await abrirCuenta(page);
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  const comentario = `${comentarioPrueba('xss')} ${malicioso}`;
  await guardarGestion(page, comentario);
  await expect(historial(page)).toContainText('<script>');
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await cerrarCuenta(page);
});
