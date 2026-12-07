import { test, expect } from '@playwright/test';
import {
  abrirCuenta, admin, captura, cerrarCuenta, comentarioPrueba, CUENTA_PRUEBA, elegirTelefono, entrar, entrarComo,
  fechaEnDias, guardarGestion, llenarListas, entrarComoAdminEnCampanaPrueba, cerrarAvisos,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// Solo lee: la pantalla Promesas y negociaciones busca y filtra.
// El Administrador debe tener activa la campaña de la cuenta de prueba (BANCO_AZTECA_LEGAL).
test('busca la cuenta de prueba y filtra por estatus y tipo', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/promesas');
  await expect(page.getByRole('heading', { name: 'Promesas y negociaciones', level: 1 })).toBeVisible();

  await page.getByRole('radio', { name: 'Todas' }).or(page.getByRole('button', { name: 'Todas' })).first().click();
  await page.getByPlaceholder('Cuenta, cliente o gestor').fill(CUENTA_PRUEBA);
  await expect(page.getByRole('row').filter({ hasText: CUENTA_PRUEBA }).first()).toBeVisible();

  for (const tipo of ['Solo promesas', 'Solo negociaciones', 'Todo']) {
    await page.getByRole('radio', { name: tipo }).or(page.getByRole('button', { name: tipo })).first().click();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('No se pudo completar')).toBeHidden();
  }
});

// GUARDA en la cuenta de prueba: el gestor registra una promesa y el administrador la cancela desde esta pantalla.
test('el administrador cancela una promesa desde Promesas y negociaciones', async ({ page, browser }) => {
  limpiarDatosDePrueba();
  // Gestor: promesa Parcial de $345.67 para mañana
  const g = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entrar(g);
  await abrirCuenta(g);
  await elegirTelefono(g);
  const c = captura(g);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Parcial$/i }).click();
  await c.getByLabel('Monto', { exact: true }).fill('345.67');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(1));
  await llenarListas(c);
  await guardarGestion(g, comentarioPrueba('promesa admin'));
  await cerrarCuenta(g);
  await g.close();

  // Administrador: la busca en Activas y la cancela
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/promesas');
  await page.getByPlaceholder('Cuenta, cliente o gestor').fill(CUENTA_PRUEBA);
  const fila = page.getByRole('row').filter({ hasText: '345.67' });
  await fila.getByRole('button', { name: /Cancelar/ }).click();
  await page.getByPlaceholder('Ej. El cliente cambió la fecha de pago').fill('Prueba: cancelada desde administración');
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(page.getByText('No se pudo completar')).toBeHidden();
  await cerrarAvisos(page, 3000);
  // Tras cancelar, la pantalla queda unos instantes tapada por el aviso: se usan los botones por su texto visible.
  await expect(page.locator('tr', { hasText: '345.67' })).toHaveCount(0); // ya no está en Activas
  await page.locator('mat-button-toggle', { hasText: 'Canceladas' }).click();
  await expect(page.locator('tr', { hasText: '345.67' }).first()).toContainText('cancelada desde administración');
});
