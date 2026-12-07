import { test, expect } from '@playwright/test';

test('pide usuario y contraseña si están vacíos', async ({ page }) => {
  await page.goto('/acceso');                                  // 1. abrir
  await page.getByRole('button', { name: 'Entrar' }).click();  // 2. hacer algo

  await expect(page.getByText('Escribe tu usuario')).toBeVisible();     // 3. revisar
  await expect(page.getByText('Escribe tu contraseña.')).toBeVisible();
});