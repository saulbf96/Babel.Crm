import { test, expect } from '@playwright/test';
import { abrirCuenta, cerrarCuenta, entrar, historial, pestana } from './ayudantes';

// Solo lee: con la cuenta de prueba abierta, cada pestaña del historial y cada bloque cargan sin error.
test('la cuenta de prueba muestra datos, teléfonos e historial completo', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);

  await expect(page.getByRole('region', { name: 'Teléfonos' }).locator('button.boton-telefono').first()).toBeVisible();

  for (const nombre of ['Gestiones', 'Promesas', 'Negociaciones', 'Pagos reportados', 'Próximas llamadas', 'Domicilios y correo']) {
    await pestana(page, nombre);
    await expect(historial(page).getByRole('tab', { name: new RegExp(`^${nombre}`) })).toHaveAttribute('aria-selected', 'true');
    await expect(historial(page).locator('table')).toBeVisible();
  }
  await expect(page.getByText('No se pudo completar')).toBeHidden();

  await cerrarCuenta(page);
});

test('muestra la productividad del día', async ({ page }) => {
  await entrar(page);
  await expect(page.getByLabel('Tu productividad de hoy')).toBeVisible();
});
