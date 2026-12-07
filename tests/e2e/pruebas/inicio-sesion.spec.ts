import { test, expect } from '@playwright/test';

test('inicia sesión y llega a Gestión', async ({ page }) => {
  const usuario = process.env.E2E_USUARIO!;      // se leen de la PowerShell,
  const contrasena = process.env.E2E_CONTRASENA!; // no quedan escritos aquí

  await page.goto('/acceso');                                              // 1. abrir
  await page.getByLabel('Usuario').fill(usuario);                          // 2. escribir usuario
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);   //    y contraseña
  await page.getByRole('button', { name: 'Entrar' }).click();              //    y entrar

  await expect(page).toHaveURL(/gestion\/nueva/);                                    // 3. revisar: estoy en Gestión
  await expect(page.getByPlaceholder('Buscar por cuenta, nombre o teléfono')).toBeVisible(); //    y veo el buscador
});