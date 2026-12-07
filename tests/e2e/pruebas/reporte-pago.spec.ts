import { test, expect } from '@playwright/test';
import {
  abrirCuenta, captura, cerrarCuenta, comentarioPrueba, elegirTelefono, entrar, fechaEnDias,
  guardarGestion, historial, llenarListas, pestana,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba: el cliente reporta que ya pagó.
test.beforeEach(() => limpiarDatosDePrueba());

test('registra un pago reportado y aparece en su pestaña', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);

  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Reporte de pago$/i }).click();
  await c.getByLabel('Monto', { exact: true }).fill('234.56');
  await c.getByLabel('Día en que pagó').fill(fechaEnDias(0));
  await llenarListas(c);
  await guardarGestion(page, comentarioPrueba('pago'));

  await pestana(page, 'Pagos reportados');
  await expect(historial(page).getByRole('row').filter({ hasText: '234.56' })).toHaveCount(1);

  await cerrarCuenta(page);
});
