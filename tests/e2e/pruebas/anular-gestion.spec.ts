import { test, expect } from '@playwright/test';
import {
  abrirCuenta, cerrarCuenta, comentarioPrueba, entrar, guardarSinContacto, historial, llenarAutorizacion, pestana,
  ventana as ventanaPorTitulo,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba: guarda un "No contesta" y lo anula con la clave del Administrador.
test.beforeEach(() => limpiarDatosDePrueba());

test('anula una gestión de hoy con autorización', async ({ page }) => {
  const comentario = comentarioPrueba('anular');
  await entrar(page);
  await abrirCuenta(page);
  await guardarSinContacto(page, comentario);

  await pestana(page, 'Gestiones');
  const fila = historial(page).getByRole('row').filter({ hasText: comentario });
  await fila.getByRole('button', { name: /Anular/ }).click();

  const ventana = ventanaPorTitulo(page, /^Anular gestión de/);
  const pidioClave = await llenarAutorizacion(ventana, 'Prueba: se guardó en la cuenta equivocada');
  await ventana.getByRole('button', { name: pidioClave ? 'Autorizar y anular' : 'Confirmar anulación' }).click();
  await expect(ventana).toBeHidden();
  await expect(page.getByText(/Gestión anulada/)).toBeVisible();

  // Queda tachada con el motivo y ya no se puede volver a anular
  await expect(fila).toContainText('Anulada');
  await expect(fila).toContainText('se guardó en la cuenta equivocada');
  await expect(fila.getByRole('button', { name: /Anular/ })).toHaveCount(0);

  await cerrarCuenta(page);
});

test('el motivo corto no se manda', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await guardarSinContacto(page, comentarioPrueba('motivo corto'));

  await pestana(page, 'Gestiones');
  await historial(page).getByRole('button', { name: /Anular/ }).first().click();
  const ventana = ventanaPorTitulo(page, /^Anular gestión de/);
  await llenarAutorizacion(ventana, 'corto');
  await ventana.getByRole('button', { name: /anular/i }).last().click();
  await expect(ventana.getByRole('alert')).toContainText('al menos 10');
  await ventana.getByRole('button', { name: 'No anular' }).click();

  await cerrarCuenta(page);
});
