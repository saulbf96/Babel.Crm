import { test, expect } from './base';
import { abrirCuenta, cerrarAvisos, cerrarCuenta, entrar, entrarComoAdminEnCampanaPrueba } from './ayudantes';
import { dentroDeLaPantalla, desborde, rutasDelMenu, sinErrores, vigilarErrores } from './vigilancia';

// TAMAÑOS DE PANTALLA (14/12/2026). Solo lee: no guarda nada.
// El portal debe ser RESPONSIVE (decisión del usuario 15/12/2026).
// En cada tamaño (monitor, laptop, tablet, celular): el login y todas las pantallas se ven completas, sin barra
// horizontal (salvo tablas con su propia barra), con los botones principales dentro de la pantalla y sin errores.
// Si una falla, el mensaje dice QUÉ se sale y hasta dónde, para arreglarlo en su CSS.

const TAMANOS = [
  { nombre: 'Monitor 1920x1080', width: 1920, height: 1080 },
  { nombre: 'Laptop 1366x768', width: 1366, height: 768 },
  { nombre: 'Laptop chica 1280x720', width: 1280, height: 720 },
  { nombre: 'Tablet horizontal 1024x768', width: 1024, height: 768 },
  { nombre: 'Tablet vertical 768x1024', width: 768, height: 1024 },
  { nombre: 'Celular 390x844', width: 390, height: 844 },
];

for (const t of TAMANOS) {
  test.describe(t.nombre, () => {
    test('Login: se ve completo y se puede usar', async ({ page }) => {
      await page.setViewportSize({ width: t.width, height: t.height });
      const errores = vigilarErrores(page);
      await page.goto('/acceso');
      // Se mide ya quieto: la entrada del formulario está animada (~1.5 s).
      await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      await dentroDeLaPantalla(page, page.getByLabel('Usuario'), 'Usuario');
      await dentroDeLaPantalla(page, page.getByLabel('Contraseña', { exact: true }), 'Contraseña');
      await dentroDeLaPantalla(page, page.getByRole('button', { name: 'Entrar' }), 'Botón Entrar');
      await expect.poll(() => desborde(page), { message: 'Login', timeout: 5000 }).toBeNull();
      sinErrores(errores, `Login ${t.nombre}`);
    });

    test('Administración: cada pantalla del menú cabe a lo ancho', async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 }); // el menú se lee en tamaño normal
      await entrarComoAdminEnCampanaPrueba(page);
      const rutas = await rutasDelMenu(page);
      await page.setViewportSize({ width: t.width, height: t.height });
      const errores = vigilarErrores(page);
      for (const ruta of rutas) {
        await page.goto(ruta);
        await cerrarAvisos(page, 800);
        await expect(page.locator('h1').first(), `${ruta}: sin título`).toBeVisible();
        await page.waitForLoadState('networkidle').catch(() => undefined);
        expect.soft(await desborde(page), `${ruta} en ${t.nombre}`).toBeNull();
        // El título y la barra de arriba (cerrar sesión) siempre a la vista
        await dentroDeLaPantalla(page, page.locator('h1').first(), `${ruta}: título`);
        await dentroDeLaPantalla(page, page.getByRole('button', { name: 'Cerrar sesión' }), `${ruta}: botón Cerrar sesión`);
        sinErrores(errores, `${ruta} en ${t.nombre}`);
      }
    });

    test('Gestión: con una cuenta abierta todo cabe y se puede capturar', async ({ page }) => {
      await page.setViewportSize({ width: t.width, height: t.height });
      await entrar(page);
      const errores = vigilarErrores(page);
      await abrirCuenta(page);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      expect.soft(await desborde(page), `Gestión en ${t.nombre}`).toBeNull();
      // Lo que el gestor usa en la llamada debe poder alcanzarse (aunque haya que bajar)
      for (const [zona, nombre] of [['Datos de la cuenta', 'Datos'], ['Teléfonos', 'Teléfonos'], ['Registrar gestión', 'Captura'],
        ['Historial de la cuenta', 'Historial']] as const) {
        const region = page.getByRole('region', { name: zona });
        await region.scrollIntoViewIfNeeded();
        await dentroDeLaPantalla(page, region, `Gestión › ${nombre}`);
      }
      sinErrores(errores, `Gestión ${t.nombre}`);
      await cerrarCuenta(page);
    });
  });
}

test.describe('Celular 390x844: menú', () => {
  test('el menú empieza cerrado, se abre con su botón y se cierra al elegir una pantalla', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrarComoAdminEnCampanaPrueba(page);
    await page.goto('/administracion/empleados');
    const menu = page.locator('mat-sidenav');
    await expect(menu, 'En celular el menú debe empezar cerrado (si no, tapa la pantalla)').toBeHidden();
    await page.getByRole('button', { name: 'Mostrar menú' }).click();
    await expect(menu).toBeVisible();
    const opcion = menu.locator('a[href$="/administracion/usuarios"]');
    const cerrados = menu.locator('button.grupo[aria-expanded="false"]');
    for (let i = 0; i < 10 && !(await opcion.isVisible()) && (await cerrados.count()) > 0; i++) await cerrados.first().click();
    await opcion.click();
    await expect(page).toHaveURL(/usuarios/);
    await expect(menu, 'Al elegir una pantalla en celular, el menú se cierra solo').toBeHidden();
  });
});
