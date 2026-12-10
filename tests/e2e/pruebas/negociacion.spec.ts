import { test, expect } from '@playwright/test';
import {
  abrirCuenta, captura, cerrarCuenta, comentarioPrueba, elegirTelefono, entrar, guardarGestion, historial,
  llenarAutorizacion, llenarListas, pestana,
  ventana as ventanaPorTitulo,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba: negociación (liquidación con descuento) y su cancelación.
test.beforeEach(() => limpiarDatosDePrueba());

test('registra una negociación con descuento y la cancela con autorización', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Liquidación con descuento$/i }).click();
  await c.getByRole('button', { name: /Calcular descuento|Calcular pagos/ }).click();

  const ventana = ventanaPorTitulo(page, /^Negociar/);
  await expect(ventana).toBeVisible();
  await ventana.getByLabel('Descuento (%)').fill('10');
  await ventana.getByLabel('Número de pagos').fill('3');
  await ventana.getByRole('button', { name: 'Usar en la gestión' }).click();
  await expect(ventana).toBeHidden();
  await expect(c).toContainText('Negociación.');

  await llenarListas(c);
  await guardarGestion(page, comentarioPrueba('negociación'));

  await pestana(page, 'Negociaciones');
  await expect(historial(page).locator('tbody tr')).not.toHaveCount(0);

  // Cancelar desde la pestaña Promesas: la primera promesa es de la negociación de 3 pagos
  await pestana(page, 'Promesas');
  // (Puede haber otras negociaciones de 3 pagos hechas a mano en la cuenta de prueba: se cuenta cuántas quedan canceladas.)
  const filas = historial(page).getByRole('row').filter({ hasText: 'Negociación · 3 pagos' });
  const canceladas = filas.filter({ hasText: 'Cancelada' });
  const activa = filas.filter({ has: page.getByRole('button', { name: /Cancelar/ }) }).first();
  await expect(activa).toBeVisible(); // la tabla ya cargó (si no, se cuentan 0 canceladas por adelantarse)
  const antes = await canceladas.count();
  await activa.getByRole('button', { name: /Cancelar/ }).click();
  const cancelar = ventanaPorTitulo(page, /^¿?Cancelar (promesa|negociación) de/);
  await expect(cancelar).toContainText('Se cancela la negociación completa');
  const pidioClave = await llenarAutorizacion(cancelar, 'Prueba: el cliente ya no acepta el plan');
  const confirmar = cancelar.getByRole('button', { name: pidioClave ? 'Autorizar y cancelar' : 'Confirmar cancelación' });
  const hecho = page.getByText(/Negociación cancelada/);
  const limite = cancelar.getByRole('alert').filter({ hasText: /Demasiados intentos/ });
  // La autorización comparte el límite de 10 por minuto con los inicios de sesión: si se topa, espera y reintenta.
  for (let intento = 1; intento <= 3; intento++) {
    await confirmar.click();
    await expect(hecho.or(limite)).toBeVisible({ timeout: 30_000 });
    if (!(await limite.isVisible())) break;
    await page.waitForTimeout(61_000);
  }
  await expect(hecho).toBeVisible();
  await expect(canceladas).toHaveCount(antes + 1);
  await cerrarCuenta(page);
});
