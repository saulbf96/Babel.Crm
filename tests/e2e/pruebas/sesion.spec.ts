import { test, expect } from '@playwright/test';
import { cerrarSesion, entrar, gestor, intentarEntrar } from './ayudantes';

// Solo lee. (El bloqueo por 3 intentos se prueba con el empleado de prueba en ciclo-usuario.spec.ts,
// para no bloquear a un usuario real.)
test('contraseña equivocada avisa y no entra', async ({ page }) => {
  await intentarEntrar(page, 'USUARIO_QUE_NO_EXISTE_E2E', 'Equivocada1!');
  await expect(page.getByRole('alert')).toContainText('Usuario y/o contraseña incorrectos');
  await expect(page).toHaveURL(/\/acceso/);
});

test('el usuario se escribe en mayúsculas', async ({ page }) => {
  await page.goto('/acceso');
  await page.getByLabel('Usuario').fill(gestor().usuario.toLowerCase());
  await expect(page.getByLabel('Usuario')).toHaveValue(gestor().usuario.toUpperCase());
});

test('cerrar sesión regresa a acceso y ya no deja entrar a Gestión', async ({ page }) => {
  await entrar(page);
  await cerrarSesion(page);
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
});

test('la sesión sigue al recargar la página', async ({ page }) => {
  await entrar(page);
  await page.reload();
  await expect(page).toHaveURL(/gestion\/nueva/);
});
