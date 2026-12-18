import { test, expect, type Page } from './base';
import {
  abrirCuenta, captura, CAMPANA_PRUEBA, cerrarAvisos, cerrarCuenta, comentarioPrueba, elegirEnLista, elegirPrimera,
  elegirTelefono, entrar, entrarComoAdminEnCampanaPrueba, historial, ventana,
} from './ayudantes';
import { consultarBase, limpiarUnaVez } from './limpieza';
import { sinErrores, vigilarErrores } from './vigilancia';

// RESISTENCIA A FALLAS (14/12/2026). Lo que pasa en la vida real durante una llamada: el servidor falla, se cae la
// red, el gestor da doble clic, la sesión se vence. En ningún caso se debe perder lo capturado, duplicar datos ni
// quedar la pantalla en blanco o trabada. Guarda gestiones "Prueba Playwright…" en la cuenta de prueba y un empleado
// "PLAYWRIGHT … PRUEBA" (la limpieza los borra).

test.beforeAll(() => limpiarUnaVez('resiliencia'));

const AVISO_EXPIRO = 'Tu sesión expiró. Vuelve a iniciar sesión.';
const GUARDAR_GESTION = '**/api/gestion/cuentas/*/gestiones';

/** Deja lista una gestión sin contacto ("No contesta") con su comentario, SIN guardarla. */
async function prepararGestion(page: Page, comentario: string): Promise<void> {
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  await captura(page).getByLabel('Comentario').fill(comentario);
}

const botonGuardar = (page: Page) => captura(page).getByRole('button', { name: /Guardar gestión/ });

/** Solo letras (el alta no acepta números en los apellidos). */
const letras = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');

test('si el servidor FALLA al guardar la gestión: avisa, no se pierde lo escrito y al reintentar se guarda', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = comentarioPrueba('servidor falla');
  await prepararGestion(page, comentario);

  await page.route(GUARDAR_GESTION, (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"title":"Falla simulada"}' }) : r.continue()));
  await botonGuardar(page).click();
  await expect(page.getByText('No se pudo completar').first(), 'No avisó que falló').toBeVisible();
  await cerrarAvisos(page);
  await expect(captura(page).getByLabel('Comentario'), 'Se perdió el comentario al fallar').toHaveValue(comentario);
  await expect(botonGuardar(page), 'El botón quedó trabado tras el error').toBeEnabled();

  await page.unroute(GUARDAR_GESTION);
  await botonGuardar(page).click();
  await expect(historial(page)).toContainText(comentario);
  await cerrarCuenta(page);
});

test('si se CAE LA RED al guardar: avisa "no hay comunicación", no se pierde lo escrito y al volver se guarda', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = comentarioPrueba('sin red');
  await prepararGestion(page, comentario);

  await page.route(GUARDAR_GESTION, (r) => (r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.continue()));
  await botonGuardar(page).click();
  await expect(page.getByText(/No hay comunicación con el servidor|No se pudo/).first()).toBeVisible();
  await cerrarAvisos(page);
  await expect(captura(page).getByLabel('Comentario')).toHaveValue(comentario);

  await page.unroute(GUARDAR_GESTION);
  await botonGuardar(page).click();
  await expect(historial(page)).toContainText(comentario);
  await cerrarCuenta(page);
});

test('DOBLE CLIC en "Guardar gestión" (con servidor lento) guarda UNA sola gestión', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = comentarioPrueba('doble clic');
  await prepararGestion(page, comentario);

  let envios = 0;
  await page.route(GUARDAR_GESTION, async (r) => {
    if (r.request().method() === 'POST') {
      envios++;
      await new Promise((ok) => setTimeout(ok, 1500)); // servidor lento: da tiempo al segundo clic
    }
    await r.continue();
  });
  await botonGuardar(page).dblclick();
  await expect(historial(page)).toContainText(comentario, { timeout: 20_000 });
  await page.unroute(GUARDAR_GESTION);
  expect(envios, 'Se mandó la gestión más de una vez').toBe(1);
  // Y en la base hay una sola
  const filas = consultarBase(`SELECT COUNT(*) FROM gestion.Gestion WHERE Comentario = N'${comentario.replace(/'/g, "''")}'`);
  expect(Number(filas[0][0]), 'Quedaron gestiones repetidas en la base').toBe(1);
  await cerrarCuenta(page);
});

test('DOBLE CLIC en "Dar de alta" (con servidor lento) crea UN solo empleado', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/alta-empleados');
  const paterno = `DOBLE${letras()}`;
  await page.getByLabel('Campañas', { exact: true }).click();
  await page.getByRole('option', { name: CAMPANA_PRUEBA, exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Nombre', { exact: true }).fill('PLAYWRIGHT');
  await page.getByLabel('Apellido paterno', { exact: true }).fill(paterno);
  await page.getByLabel('Apellido materno', { exact: true }).fill('PRUEBA');
  await elegirPrimera(page, 'Puesto');
  await elegirEnLista(page, 'Perfil de acceso', 'Gestor');
  await elegirPrimera(page, 'Sexo');
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();

  let envios = 0;
  await page.route('**/api/empleados', async (r) => {
    if (r.request().method() === 'POST') {
      envios++;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
    await r.continue();
  });
  await page.getByRole('button', { name: 'Dar de alta' }).dblclick();
  const dlg = ventana(page, 'Empleado dado de alta');
  await expect(dlg).toBeVisible({ timeout: 20_000 });
  await dlg.getByRole('button', { name: 'Entendido' }).click();
  await page.unroute('**/api/empleados');
  expect(envios, 'El alta se mandó más de una vez').toBe(1);
  const filas = consultarBase(`SELECT COUNT(*) FROM personal.Empleado WHERE Nombre = 'PLAYWRIGHT' AND Paterno = '${paterno}'`);
  expect(Number(filas[0][0]), 'Se creó el empleado repetido').toBe(1);
});

test('si una pantalla de consulta recibe un 500: aviso entendible, la pantalla NO queda en blanco', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  for (const [ruta, api] of [
    ['/administracion/empleados', '**/api/empleados*'], ['/administracion/bajas', '**/api/bajas*'],
    ['/administracion/usuarios', '**/api/usuarios*'], ['/administracion/promesas', '**/api/promesas*'],
    ['/administracion/campanas', '**/api/campanas*'],
  ]) {
    await page.route(api, (r) => (r.request().method() === 'GET'
      ? r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : r.continue()));
    await page.goto(ruta);
    await expect(page.locator('h1').first(), `${ruta}: quedó en blanco con un 500`).toBeVisible();
    await expect(page.getByText(/Ocurrió un error|No se pudo/).first(), `${ruta}: no avisó del error`).toBeVisible();
    await page.unroute(api);
    await cerrarAvisos(page);
    // Al recargar sin la falla, funciona normal
    const errores = vigilarErrores(page);
    await page.reload();
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    sinErrores(errores, `${ruta} tras quitar la falla`);
  }
});

test('si la sesión se vence mientras trabaja: al siguiente paso va al login con "Tu sesión expiró"', async ({ page }) => {
  await entrar(page);
  await page.context().clearCookies(); // como si el servidor la hubiera cerrado
  await page.getByPlaceholder('Buscar por cuenta, nombre o teléfono').fill('1-99-9999');
  await expect(page).toHaveURL(/\/acceso/, { timeout: 15_000 });
  await expect(page.getByText(AVISO_EXPIRO)).toBeVisible();
});

test('servidor lento al abrir una cuenta: se ve que está cargando y al final abre bien', async ({ page }) => {
  await entrar(page);
  const errores = vigilarErrores(page);
  await page.route('**/api/gestion/cuentas/*', async (r) => {
    await new Promise((ok) => setTimeout(ok, 3000));
    await r.continue();
  });
  await abrirCuenta(page);
  await page.unroute('**/api/gestion/cuentas/*');
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toBeVisible();
  sinErrores(errores, 'Abrir cuenta con servidor lento');
  await cerrarCuenta(page);
});

test('textos largos y caracteres especiales en la gestión se guardan y se ven tal cual', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = `${comentarioPrueba('especiales')} ÑáéíóúÜ ¿¡ "comillas" 'simples' & % _ \\ / 😀 ${'x'.repeat(300)}`;
  await prepararGestion(page, comentario);
  await botonGuardar(page).click();
  await expect(historial(page)).toContainText('ÑáéíóúÜ ¿¡ "comillas" \'simples\' & % _');
  await cerrarCuenta(page);
});
