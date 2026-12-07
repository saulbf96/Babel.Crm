import { test, expect } from '@playwright/test';
import { entrar, abrirCuenta, cerrarCuenta } from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// Esta prueba GUARDA una gestión de verdad en la cuenta de prueba 1-99-9999-999999
// (sin contacto, "No contesta"). Antes de correr se borra lo de corridas anteriores.
test.beforeEach(() => limpiarDatosDePrueba());

test('guarda una gestión sin contacto y aparece en el historial', async ({ page }) => {
  // Comentario único, para encontrar ESTA gestión en el historial
  const comentario = `Prueba Playwright ${Date.now()}`;

  // 1. Entrar y 2. abrir la cuenta de prueba
  await entrar(page);
  await abrirCuenta(page);

  // 3. Elegir el primer teléfono activo
  const telefonos = page.getByRole('region', { name: 'Teléfonos' });
  await telefonos.locator('button.boton-telefono:enabled').first().click();

  // 4. Llenar "Registrar gestión": sin contacto -> No contesta -> comentario
  const captura = page.getByRole('region', { name: 'Registrar gestión' });
  await captura.getByRole('button', { name: 'No', exact: true }).click();
  await captura.getByRole('button', { name: 'No contesta', exact: true }).click();
  await captura.getByLabel('Comentario').fill(comentario);

  // 5. Guardar
  await captura.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(page.getByText('Gestión guardada.')).toBeVisible();

  // 6. Revisar que quedó en el historial, con nuestro comentario
  const historial = page.getByRole('region', { name: 'Historial de la cuenta' });
  await expect(historial).toContainText(comentario);

  // 7. Cerrar la cuenta para dejarla libre
  await cerrarCuenta(page);
});
