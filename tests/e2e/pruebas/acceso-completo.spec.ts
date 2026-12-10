import { test, expect } from '@playwright/test';
import { admin, cerrarAvisos, codigoApi, entrar, entrarComo, gestor, jsonApi, ventanaDe } from './ayudantes';

// Solo lee (no guarda nada). Lo que falta de Acceso y sesión además de acceso / inicio-sesion / sesion / ciclo-usuario.
// La prueba del límite de intentos va AL FINAL y espera 1 minuto para no estorbar a las demás.

/** Todas las direcciones del sistema (menos acceso). */
const RUTAS = [
  '/inicio', '/gestion/nueva', '/administracion/empleados', '/administracion/alta-empleados', '/administracion/bajas',
  '/administracion/asignar-personal', '/administracion/cambiar-cartera', '/administracion/promesas',
  '/administracion/campanas', '/administracion/configuracion', '/administracion/carga-asignaciones',
  '/administracion/usuarios', '/cambiar-contrasena',
];

/** Aviso del login cuando se venció la sesión o entró por dirección a algo que no le toca (10/12/2026). */
const AVISO_EXPIRO = 'Tu sesión expiró. Vuelve a iniciar sesión.';

test('sin sesión, TODAS las direcciones del sistema mandan a iniciar sesión (con aviso de sesión expirada)', async ({ page }) => {
  for (const ruta of RUTAS) {
    await page.goto(ruta);
    await expect(page, `La dirección ${ruta} dejó entrar sin sesión`).toHaveURL(/\/acceso/);
    // Pegar la dirección de una pantalla = sesión expirada. (Cambiar contraseña es parte del login: sin aviso.)
    if (ruta !== '/inicio' && ruta !== '/cambiar-contrasena') {
      await expect(page.getByText(AVISO_EXPIRO), `${ruta}: falta el aviso`).toBeVisible();
    }
  }
});

test('sin sesión, abrir la entrada normal NO dice que la sesión expiró', async ({ page }) => {
  for (const ruta of ['/', '/inicio']) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/acceso$/);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(page.getByText(AVISO_EXPIRO)).toHaveCount(0);
  }
});

test('quien tiene Gestión: Inicio lo manda directo a Gestión', async ({ page }) => {
  await entrar(page);
  await page.goto('/inicio');
  await expect(page).toHaveURL(/gestion\/nueva/);
});

test('una dirección que no existe manda al inicio', async ({ page }) => {
  await entrarComo(page, admin());
  await page.goto('/esta-direccion-no-existe');
  await expect(page).not.toHaveURL(/esta-direccion-no-existe/);
  await expect(page).toHaveURL(/\/(inicio|gestion\/nueva)/);
});

test('con sesión pero sin permiso: pegar la dirección le CIERRA la sesión y va al login con aviso', async ({ page }) => {
  await entrar(page); // gestor: no tiene Usuarios
  const sesion = await jsonApi<{ permisos: string[] }>(page, 'GET', '/api/sesion');
  test.skip(sesion.permisos.includes('usuarios'), 'E2E_USUARIO tiene permiso de Usuarios: usa un gestor sin administración.');
  await page.goto('/administracion/usuarios');
  await expect(page).toHaveURL(/\/acceso\?expiro=1/);
  await expect(page.getByText(AVISO_EXPIRO)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Acceso denegado' })).toHaveCount(0);
  // La sesión quedó cerrada de verdad (también en el servidor)
  expect((await page.request.get('/api/sesion', { failOnStatusCode: false })).status()).toBe(401);
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
  // Al volver a entrar, el aviso ya no está y llega a su pantalla de siempre
  await entrar(page);
  await expect(page).toHaveURL(/\/(inicio|gestion\/nueva)/);
  await expect(page.getByText(AVISO_EXPIRO)).toHaveCount(0);
});

test('el mismo usuario en DOS computadoras: al entrar en la segunda, la primera se cierra con "Tu sesión expiró"', async ({ page }) => {
  const pc1 = await ventanaDe(page, gestor());
  expect(await codigoApi(pc1, 'GET', '/api/sesion')).toBe(200);
  const pc2 = await ventanaDe(page, gestor());
  // El servidor revisa la sesión cada 10 s: la primera deja de servir en segundos
  await expect.poll(() => codigoApi(pc1, 'GET', '/api/sesion'), { timeout: 20_000 }).toBe(401);
  await pc1.goto('/gestion/nueva');
  await expect(pc1).toHaveURL(/\/acceso\?expiro=1/);
  await expect(pc1.getByText(AVISO_EXPIRO)).toBeVisible();
  // La segunda sigue trabajando
  expect(await codigoApi(pc2, 'GET', '/api/sesion')).toBe(200);
  await pc2.goto('/gestion/nueva');
  await expect(pc2).toHaveURL(/gestion\/nueva/);
  // "Salir" en la segunda no estorba: después se puede entrar de nuevo normal
  await pc1.context().close();
  await pc2.context().close();
});

test('ROOT entra, ve todas las opciones del menú y abre cada pantalla', async ({ page }) => {
  const usuario = process.env.E2E_ROOT_USUARIO;
  const contrasena = process.env.E2E_ROOT_CONTRASENA;
  test.skip(!usuario || !contrasena, 'Pon $env:E2E_ROOT_USUARIO y $env:E2E_ROOT_CONTRASENA para esta prueba.');
  await entrarComo(page, { usuario: usuario!, contrasena: contrasena! });
  const sesion = await jsonApi<{ esRoot: boolean; menu: { titulo: string; ruta: string }[] }>(page, 'GET', '/api/sesion');
  expect(sesion.esRoot).toBe(true);
  const pantallas = sesion.menu.filter((m) => m.ruta);
  expect(pantallas.length).toBeGreaterThanOrEqual(12); // Inicio, Gestión y las 10 de Administración
  for (const m of pantallas) {
    await page.goto(m.ruta);
    await expect(page, `ROOT no pudo abrir ${m.titulo}`).not.toHaveURL(/\/acceso/);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('No se pudo completar')).toBeHidden();
  }
});

test('inactividad: al pasar los minutos sin actividad la sesión se cierra sola', async ({ page }) => {
  // Se adelanta el reloj del navegador en lugar de esperar 15-60 minutos de verdad.
  await page.clock.install();
  await entrar(page);
  const { minutosInactividad } = await jsonApi<{ minutosInactividad: number }>(page, 'GET', '/api/sesion');
  await cerrarAvisos(page);
  await page.clock.fastForward(`${String(minutosInactividad + 1).padStart(2, '0')}:00`);
  await expect(page).toHaveURL(/\/acceso/, { timeout: 30_000 });
  await expect(page.getByText(AVISO_EXPIRO)).toBeVisible();
  // La sesión guardada ya no sirve: que la siguiente prueba entre de nuevo
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
});

test('muchos intentos seguidos desde la misma computadora: pide esperar (y luego espera 1 minuto)', async ({ page }) => {
  // El servidor acepta 10 inicios de sesión por minuto por computadora.
  let limite = false;
  for (let i = 1; i <= 12 && !limite; i++) {
    await page.goto('/acceso');
    await page.getByLabel('Usuario').fill('USUARIO_QUE_NO_EXISTE_E2E');
    await page.getByLabel('Contraseña', { exact: true }).fill(`Equivocada${i}!`);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    limite = await page.getByRole('alert').filter({ hasText: /Demasiados intentos/ }).isVisible();
  }
  expect(limite, 'Después de 12 intentos no pidió esperar').toBe(true);
  await page.waitForTimeout(61_000); // para que las siguientes pruebas puedan entrar
});
