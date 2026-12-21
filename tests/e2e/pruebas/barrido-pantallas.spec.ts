import { test, expect, type Page } from './base';
import {
  abrirCuenta, cerrarAvisos, cerrarCuenta, cerrarFlotantes, entrar, entrarComo, entrarComoAdminEnCampanaPrueba, gestor, historial,
} from './ayudantes';
import { rutasDelMenu, sinErrores, vigilarErrores } from './vigilancia';

// BARRIDO DE PANTALLAS (14/12/2026). Solo lee: no guarda nada.
// Cada usuario (Administrador, Gestor y ROOT si hay variables) abre TODAS las pantallas de su menú, cada pestaña,
// recarga (F5) y usa Atrás/Adelante. En ninguna debe haber: error de JavaScript, error en la consola, respuesta 500
// de la API, pantalla en blanco ni el aviso "Ocurrió un error".

const ERROR_GENERAL = 'Ocurrió un error';

/** La pantalla cargó: tiene su título y no muestra el error general. */
async function pantallaBien(page: Page, ruta: string): Promise<void> {
  await expect(page.locator('h1').first(), `${ruta}: no tiene título (¿pantalla en blanco?)`).toBeVisible();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await expect.soft(page.getByText(ERROR_GENERAL), `${ruta}: salió "${ERROR_GENERAL}"`).toHaveCount(0);
}

/** Abre cada pantalla del menú, la recarga y revisa que no haya errores. */
async function recorrerMenu(page: Page, quien: string): Promise<string[]> {
  const errores = vigilarErrores(page);
  const rutas = await rutasDelMenu(page);
  expect(rutas.length, `${quien} no tiene pantallas en su menú`).toBeGreaterThan(0);
  for (const ruta of rutas) {
    await page.goto(ruta);
    await cerrarAvisos(page, 1000);
    await expect(page, `${quien}: ${ruta} lo sacó de la sesión`).not.toHaveURL(/\/acceso/);
    await pantallaBien(page, ruta);
    sinErrores(errores, `${quien} en ${ruta}`);
    await page.reload();
    await expect(page, `${quien}: al recargar ${ruta} perdió la sesión`).not.toHaveURL(/\/acceso/);
    await pantallaBien(page, `${ruta} (recargada)`);
    sinErrores(errores, `${quien} en ${ruta} tras recargar`);
  }
  return rutas;
}

test.describe('Administrador', () => {
  test('abre TODAS las pantallas de su menú (y las recarga) sin ningún error', async ({ page }) => {
    await entrarComoAdminEnCampanaPrueba(page);
    const rutas = await recorrerMenu(page, 'Administrador');
    // El administrador de las pruebas tiene todos los permisos: deben estar todas las de administración.
    for (const r of ['/administracion/empleados', '/administracion/alta-empleados', '/administracion/bajas',
      '/administracion/usuarios', '/administracion/configuracion', '/administracion/campanas']) {
      expect.soft(rutas, `Falta ${r} en el menú del Administrador`).toContain(r);
    }
  });

  test('Configuración: cada pestaña (y las dos vistas de Recesos) abre sin error', async ({ page }) => {
    await entrarComoAdminEnCampanaPrueba(page);
    const errores = vigilarErrores(page);
    await page.goto('/administracion/configuracion');
    const pestanas = page.locator('mat-tab-group').getByRole('tab');
    await expect(pestanas.first(), 'Configuración sin pestañas').toBeVisible();
    const total = await pestanas.count();
    expect(total, 'Configuración con menos pestañas de las esperadas').toBeGreaterThanOrEqual(8);
    for (let i = 0; i < total; i++) {
      const nombre = (await pestanas.nth(i).innerText()).trim();
      await pestanas.nth(i).click();
      await expect(pestanas.nth(i)).toHaveAttribute('aria-selected', 'true');
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await expect.soft(page.getByText(ERROR_GENERAL), `Pestaña ${nombre}`).toHaveCount(0);
      if (nombre === 'Recesos') {
        for (const vista of ['Programados', 'Tipos de receso']) {
          await page.getByRole('radio', { name: vista }).or(page.getByRole('button', { name: vista })).first().click();
          await page.waitForLoadState('networkidle').catch(() => undefined);
          sinErrores(errores, `Configuración › Recesos › ${vista}`);
        }
      }
      sinErrores(errores, `Configuración › ${nombre}`);
    }
  });

  test('Atrás y Adelante del navegador entre pantallas funcionan sin error', async ({ page }) => {
    await entrarComoAdminEnCampanaPrueba(page);
    const errores = vigilarErrores(page);
    const camino = ['/administracion/empleados', '/administracion/bajas', '/administracion/usuarios'];
    for (const r of camino) {
      await page.goto(r);
      await pantallaBien(page, r);
    }
    await page.goBack();
    await expect(page).toHaveURL(/bajas/);
    await pantallaBien(page, 'Atrás a Bajas');
    await page.goBack();
    await expect(page).toHaveURL(/empleados/);
    await pantallaBien(page, 'Atrás a Empleados');
    await page.goForward();
    await expect(page).toHaveURL(/bajas/);
    await pantallaBien(page, 'Adelante a Bajas');
    sinErrores(errores, 'Atrás/Adelante');
  });
});

test.describe('Gestor', () => {
  test('abre TODAS las pantallas de su menú (y las recarga) sin ningún error', async ({ page }) => {
    await entrarComo(page, gestor());
    await recorrerMenu(page, 'Gestor');
  });

  test('Gestión: cuenta abierta, cada pestaña del historial y recargar con la cuenta abierta, sin error', async ({ page }) => {
    await entrar(page);
    const errores = vigilarErrores(page);
    await abrirCuenta(page);
    const pestanas = historial(page).getByRole('tab');
    const total = await pestanas.count();
    expect(total).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < total; i++) {
      await pestanas.nth(i).click();
      await page.waitForLoadState('networkidle').catch(() => undefined);
      sinErrores(errores, `Historial › ${(await pestanas.nth(i).innerText()).trim()}`);
    }
    // Herramientas de la barra
    for (const boton of ['Calculadora', 'Notas']) {
      const b = page.getByRole('button', { name: new RegExp(boton) }).first();
      if (await b.isVisible()) await b.click();
    }
    await cerrarFlotantes(page); // se quedan abiertas entre sesiones: se cierran para no tapar otras pruebas
    sinErrores(errores, 'Calculadora y Notas');
    await page.reload();
    await expect(page).toHaveURL(/gestion\/nueva/);
    await expect(page.locator('h1').first()).toBeVisible();
    sinErrores(errores, 'Gestión recargada');
    // Se deja la cuenta libre
    await abrirCuenta(page);
    await cerrarCuenta(page);
  });
});

test.describe('ROOT', () => {
  test('abre TODAS las pantallas de su menú (y las recarga) sin ningún error', async ({ page }) => {
    const usuario = process.env.E2E_ROOT_USUARIO;
    const contrasena = process.env.E2E_ROOT_CONTRASENA;
    test.skip(!usuario || !contrasena, 'Sin $env:E2E_ROOT_USUARIO / E2E_ROOT_CONTRASENA');
    await entrarComo(page, { usuario: usuario!, contrasena: contrasena! });
    await recorrerMenu(page, 'ROOT');
  });
});
