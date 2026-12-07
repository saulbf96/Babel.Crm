import { test, expect } from '@playwright/test';
import { entrar } from './ayudantes';

// Solo lee: el gestor NO puede entrar a pantallas de administración aunque escriba la dirección.
const PANTALLAS_ADMIN = [
  ['/administracion/usuarios', 'Usuarios'],
  ['/administracion/campanas', 'Campañas'],
  ['/administracion/promesas', 'Promesas y negociaciones'],
  ['/administracion/carga-asignaciones', 'Carga de asignaciones'],
] as const;

for (const [ruta, titulo] of PANTALLAS_ADMIN) {
  test(`el gestor no entra a ${titulo}`, async ({ page }) => {
    await entrar(page);
    const esAdmin = await page.getByRole('button', { name: 'Administración' }).isVisible();
    test.skip(esAdmin, 'E2E_USUARIO tiene permisos de administración: usa un gestor (perfil Gestor) para esta prueba.');
    await page.goto(ruta);
    await expect(page).not.toHaveURL(new RegExp(ruta));
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeHidden();
  });
}

test('sin sesión manda a iniciar sesión', async ({ page }) => {
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
});
