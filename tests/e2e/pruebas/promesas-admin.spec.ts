import { test, expect } from '@playwright/test';
import {
  abrirCuenta, admin, captura, cerrarCuenta, comentarioPrueba, CUENTA_PRUEBA, elegirTelefono, entrar, entrarComo,
  fechaEnDias, guardarGestion, llenarListas, entrarComoAdminEnCampanaPrueba, cerrarAvisos,
} from './ayudantes';
import { consultarBase, limpiarDatosDePrueba } from './limpieza';
import { CAMPANA_PRUEBA, gestor } from './ayudantes';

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

// GUARDA: una negociación de BABEL (migrada: SIN promesa) solo se cancela desde esta pantalla
// (POST /api/promesas/negociacion/{n}/cancelar). Se crea una igual a las migradas en la cuenta de prueba y se cancela.
test('el administrador cancela una negociación migrada de BABEL (sin promesa)', async ({ page }) => {
  const MONTO = '456.78';
  const borrar = () => consultarBase(`DELETE n FROM gestion.Negociacion n JOIN cuentas.Cuenta c ON c.IdCuenta = n.IdCuenta
    WHERE c.NumeroCuenta = '${CUENTA_PRUEBA}' AND n.IdPromesa IS NULL AND n.MontoFinal = ${MONTO}`);
  borrar();
  consultarBase(`INSERT INTO gestion.Negociacion (IdCuenta, IdCampana, IdEmpleado, TipoNegociacion, MontoOriginal, MontoFinal, NumeroPagos, FechaPrimerPago, Comentario)
    SELECT c.IdCuenta, c.IdCampana, (SELECT IdEmpleado FROM seguridad.Usuario WHERE Usuario = '${gestor().usuario.toUpperCase()}'),
           'LIQUIDACION', 500, ${MONTO}, 1, DATEADD(DAY, 2, CAST(SYSDATETIME() AS date)), N'Prueba Playwright: como las de BABEL'
    FROM cuentas.Cuenta c JOIN campanas.Campana k ON k.IdCampana = c.IdCampana
    WHERE c.NumeroCuenta = '${CUENTA_PRUEBA}' AND k.Nombre = '${CAMPANA_PRUEBA}'`);
  try {
    await entrarComoAdminEnCampanaPrueba(page);
    await page.goto('/administracion/promesas');
    await page.locator('mat-button-toggle', { hasText: 'Solo negociaciones' }).click();
    await page.getByPlaceholder('Cuenta, cliente o gestor').fill(CUENTA_PRUEBA);
    const fila = page.getByRole('row').filter({ hasText: '456.78' });
    await fila.getByRole('button', { name: /Cancelar/ }).click();
    await expect(page.getByRole('heading', { name: /Cancelar negociación/ })).toBeVisible();
    await page.getByPlaceholder('Ej. El cliente cambió la fecha de pago').fill('Prueba: negociación de BABEL cancelada');
    await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
    await expect(page.getByText('No se pudo completar')).toBeHidden();
    await expect(page.getByText(/quedó cancelada/)).toBeVisible();
    const queda = consultarBase(`SELECT COUNT(*) FROM gestion.Negociacion n JOIN cuentas.Cuenta c ON c.IdCuenta = n.IdCuenta
      WHERE c.NumeroCuenta = '${CUENTA_PRUEBA}' AND n.MontoFinal = ${MONTO} AND n.FechaCancelacion IS NOT NULL
        AND n.MotivoCancelacion LIKE '%negociación de BABEL cancelada%'`)[0][0];
    expect(queda).toBe('1');
  } finally {
    borrar();
  }
});
