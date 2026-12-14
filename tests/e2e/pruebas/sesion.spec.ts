import { test, expect } from '@playwright/test';
import { cerrarSesion, entrar, gestor, intentarEntrar } from './ayudantes';

// Solo lee. (El bloqueo por 3 intentos se prueba con el empleado de prueba en ciclo-usuario.spec.ts,
// para no bloquear a un usuario real.)
test('contraseña equivocada avisa y no entra', async ({ page }) => {
  await intentarEntrar(page, 'USUARIO_QUE_NO_EXISTE_E2E', 'Equivocada1!');
  await expect(page.getByRole('alert')).toContainText('Usuario y/o contraseña incorrectos');
  await expect(page).toHaveURL(/\/acceso/);
});

// 11/12/2026 (bug del usuario): con un usuario que NO existe decía "El usuario se bloqueó por intentos fallidos".
// Un usuario que no existe nunca se "bloquea": siempre dice incorrectos (o, al seguir, que espere por demasiados intentos).
test('usuario que no existe: por más intentos NUNCA dice que se bloqueó', async ({ page }) => {
  const fantasma = `NOEXISTE${Date.now() % 100000}`;
  for (let i = 1; i <= 4; i++) {
    await intentarEntrar(page, fantasma, `Equivocada${i}!`);
    const alerta = page.getByRole('alert');
    await expect(alerta).toContainText(/incorrectos|Demasiados intentos/);
    await expect(alerta).not.toContainText('se bloqueó');
    await expect(page).toHaveURL(/\/acceso/);
  }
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
