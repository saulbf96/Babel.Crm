import { test, expect } from '@playwright/test';
import {
  abrirCuenta, captura, cerrarCuenta, comentarioPrueba, elegirTelefono, entrar, fechaEnDias,
  guardarGestion, historial, llenarAutorizacion, llenarListas, pestana,
  ventana as ventanaPorTitulo,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba: registra una promesa "Parcial" y la cancela con la clave del Administrador.
// Antes de correr se borra lo de corridas anteriores (la auditoría NO se borra).
test.beforeEach(() => limpiarDatosDePrueba());

test('registra una promesa y la cancela con autorización', async ({ page }) => {
  const comentario = comentarioPrueba('promesa');
  await entrar(page);
  await abrirCuenta(page);

  // 1. Registrar la promesa: Sí -> Promesa de pago -> Parcial, $123.45 para mañana
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Parcial$/i }).click();
  await c.getByLabel('Monto', { exact: true }).fill('123.45');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(1));
  await llenarListas(c);
  await guardarGestion(page, comentario);

  // 2. Sale en la pestaña Promesas como pendiente, con su botón Cancelar
  await pestana(page, 'Promesas');
  const fila = historial(page).getByRole('row').filter({ hasText: '123.45' });
  await expect(fila).toHaveCount(1);

  // 3. Cancelar: primero con contraseña equivocada (debe rechazar), luego con la buena
  await fila.getByRole('button', { name: /Cancelar/ }).click();
  const ventana = ventanaPorTitulo(page, /^¿?Cancelar (promesa|negociación) de/);
  const pidioClave = await llenarAutorizacion(ventana, 'Prueba: el cliente cambió la fecha', 'contrasena-equivocada');
  if (pidioClave) {
    await ventana.getByRole('button', { name: 'Autorizar y cancelar' }).click();
    await expect(ventana.getByRole('alert')).toBeVisible();
    await expect(ventana.locator('input[name="contrasenaAutoriza"]')).toHaveValue(''); // la borra al fallar
    await llenarAutorizacion(ventana, 'Prueba: el cliente cambió la fecha');
    await ventana.getByRole('button', { name: 'Autorizar y cancelar' }).click();
  } else {
    await ventana.getByRole('button', { name: 'Confirmar cancelación' }).click();
  }
  await expect(ventana).toBeHidden();
  await expect(page.getByText(/Promesa cancelada/)).toBeVisible();

  // 4. Queda cancelada, con el motivo y sin botón Cancelar
  await expect(fila).toContainText('Cancelada');
  await expect(fila).toContainText('el cliente cambió la fecha');
  await expect(fila.getByRole('button', { name: /Cancelar/ })).toHaveCount(0);

  await cerrarCuenta(page);
});
