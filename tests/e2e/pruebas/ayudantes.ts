import { expect, type Page } from '@playwright/test';

// Pasos que se repiten en varias pruebas. Si cambia la pantalla, se arregla SOLO aquí.

/** Cuenta de prueba (está en BANCO_AZTECA_LEGAL). */
export const CUENTA_PRUEBA = '1-99-9999-999999';

/** Inicia sesión con el usuario de las variables E2E_USUARIO / E2E_CONTRASENA y llega a Gestión. */
export async function entrar(page: Page): Promise<void> {
  const usuario = process.env.E2E_USUARIO;
  const contrasena = process.env.E2E_CONTRASENA;
  if (!usuario || !contrasena) {
    throw new Error('Faltan $env:E2E_USUARIO y $env:E2E_CONTRASENA en la PowerShell.');
  }
  await page.goto('/acceso');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/gestion\/nueva/);
}

/** Abre una cuenta desde el buscador de Gestión (con una sola coincidencia se abre sola). */
export async function abrirCuenta(page: Page, numero = CUENTA_PRUEBA): Promise<void> {
  await page.getByPlaceholder('Buscar por cuenta, nombre o teléfono').fill(numero);
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toContainText(`Cuenta ${numero}`);
}

/** Cierra la cuenta abierta para dejarla libre. */
export async function cerrarCuenta(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toBeHidden();
}
