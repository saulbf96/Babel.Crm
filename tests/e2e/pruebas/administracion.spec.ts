import { test, expect } from '@playwright/test';
import { admin, avisoError, CAMPANA_PRUEBA, entrarComo } from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// Administración: configuración (agrega, edita y borra opciones "PRUEBA PLAYWRIGHT"), campañas,
// carga de asignaciones y cambio de cartera. No crea campañas ni carga archivos (eso cambia cuentas reales).
test.beforeEach(async ({ page }) => {
  limpiarDatosDePrueba();
  await entrarComo(page, admin());
});

test('configuración: abre todas sus pestañas sin error', async ({ page }) => {
  await page.goto('/administracion/configuracion');
  for (const pestana of ['Tipificación', 'Recesos', 'Lugares de pago', 'Razones de mora', 'Fuentes de ingreso', 'Sesión', 'Puestos', 'Perfiles']) {
    await page.getByRole('tab', { name: pestana }).click();
    await expect(page.getByRole('tab', { name: pestana })).toHaveAttribute('aria-selected', 'true');
    await page.waitForLoadState('networkidle');
    await expect(avisoError(page)).toBeHidden();
  }
  await page.getByRole('tab', { name: 'Recesos' }).click();
  await page.getByRole('radio', { name: 'Programados' }).or(page.getByRole('button', { name: 'Programados' })).first().click();
  await page.waitForLoadState('networkidle');
  await expect(avisoError(page)).toBeHidden();
});

// Agregar, editar y borrar en Lugares de pago, Razones de mora y Fuentes de ingreso lo prueba campana-propia.spec.ts
// en su campaña de prueba (aquí no se toca la lista general real).

test('campañas: busca, abre editar y layout, y valida la nueva sin nombre', async ({ page }) => {
  await page.goto('/administracion/campanas');
  await page.getByPlaceholder('Nombre de la campaña').fill(CAMPANA_PRUEBA);
  const fila = page.getByRole('row').filter({ hasText: CAMPANA_PRUEBA });
  await expect(fila).toBeVisible();

  await fila.getByRole('button', { name: /Editar/ }).click();
  await expect(page.getByRole('heading', { name: 'Editar campaña' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await fila.getByRole('button', { name: /Layout/ }).click();
  const layout = page.getByRole('dialog');
  await expect(layout.getByRole('heading', { name: new RegExp(`Layout de ${CAMPANA_PRUEBA}`) })).toBeVisible();
  await layout.getByRole('button', { name: 'Cancelar' }).click();
  await expect(layout).toBeHidden();

  await page.getByRole('button', { name: /Nueva campaña/ }).click();
  await page.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(page.getByRole('heading', { name: 'Nueva campaña' })).toBeVisible(); // no se crea sin nombre
  await page.getByRole('button', { name: 'Cancelar' }).click();
});

test('carga de asignaciones: sin archivo no deja revisar y el historial carga', async ({ page }) => {
  await page.goto('/administracion/carga-asignaciones');
  await expect(page.getByRole('heading', { name: 'Historial de cargas' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Revisar archivo/ })).toBeDisabled();
  await expect(avisoError(page)).toBeHidden();
});

test('cambio de cartera: se cambia a otra y regresa', async ({ page }) => {
  await page.goto('/administracion/cambiar-cartera');
  // Se espera a que cargue la tabla (si se cuenta antes, salen 0 y la prueba se salta).
  await expect(page.getByRole('row').filter({ hasText: CAMPANA_PRUEBA })).toBeVisible();
  const otra = page.getByRole('row').filter({ hasNotText: CAMPANA_PRUEBA }).getByRole('button', { name: /Entrar/ }).first();
  test.skip((await otra.count()) === 0, 'El administrador solo tiene una cartera.');
  await otra.click();
  await expect(page.getByText(/Ahora estás en la cartera/)).toBeVisible();

  await page.goto('/administracion/cambiar-cartera');
  await page.getByRole('row').filter({ hasText: CAMPANA_PRUEBA }).getByRole('button', { name: /Entrar/ }).click();
  await expect(page.getByText(`Ahora estás en la cartera ${CAMPANA_PRUEBA}.`)).toBeVisible();
});

test('altas registradas y consultas de personal cargan', async ({ page }) => {
  await page.goto('/administracion/alta-empleados');
  await expect(page.getByRole('heading', { name: 'Altas registradas' })).toBeVisible();
  await page.goto('/administracion/empleados');
  for (const estatus of ['Inactivos', 'Todos', 'Activos']) {
    await page.getByRole('radio', { name: estatus }).or(page.getByRole('button', { name: estatus })).first().click();
    await page.waitForLoadState('networkidle');
    await expect(avisoError(page)).toBeHidden();
  }
});
