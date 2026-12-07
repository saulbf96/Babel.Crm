import { test, expect } from '@playwright/test';
import { admin, entrarComo } from './ayudantes';

// Solo lee: el Administrador abre cada pantalla y carga sin error.
// Es la revisión rápida después de migrar la base: cada pantalla llama a sus procedimientos.
const PANTALLAS = [
  ['/administracion/empleados', 'Consulta de empleados'],
  ['/administracion/alta-empleados', 'Alta de empleados'],
  ['/administracion/asignar-personal', 'Asignación de cartera'],
  ['/administracion/cambiar-cartera', 'Cambio de cartera'],
  ['/administracion/campanas', 'Campañas'],
  ['/administracion/configuracion', 'Configuración'],
  ['/administracion/carga-asignaciones', 'Carga de asignaciones'],
  ['/administracion/usuarios', 'Usuarios'],
  ['/administracion/promesas', 'Promesas y negociaciones'],
  ['/administracion/bajas', 'Bajas de personal'],
] as const;

for (const [ruta, titulo] of PANTALLAS) {
  test(`abre ${titulo} sin error`, async ({ page }) => {
    await entrarComo(page, admin());
    await page.goto(ruta);
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible();
    // Darle tiempo a que terminen de cargar sus datos y revisar que no salió el aviso de error.
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('No se pudo completar')).toBeHidden();
  });
}
