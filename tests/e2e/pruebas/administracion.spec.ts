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

for (const [pestana, titulo] of [
  ['Lugares de pago', 'Lugar de pago'],
  ['Razones de mora', 'Razón de mora'],
  ['Fuentes de ingreso', 'Fuente de ingreso'],
] as const) {
  test(`configuración: agrega, edita y borra en ${pestana}`, async ({ page }) => {
    await page.goto('/administracion/configuracion');
    await page.getByRole('tab', { name: pestana }).click();
    const panel = page.getByRole('tabpanel', { name: pestana });

    // Si la campaña usa la lista general no se toca: crear su lista propia cambiaría la configuración real.
    await expect(panel.getByRole('table').first()).toBeVisible();
    // Esperar a que diga de quién es la lista: "Usa la lista general" o "Lista de <campaña>".
    const general = panel.getByText('Usa la lista general');
    await expect(general.or(panel.getByText(/^Lista de /))).toBeVisible();
    const usaGeneral = await general.isVisible();
    test.skip(usaGeneral, `La campaña activa usa la lista general de ${pestana}: no se modifica.`);

    // Agregar
    await panel.getByRole('button', { name: /Agregar/ }).first().click();
    await panel.getByRole('textbox', { name: titulo }).fill('PRUEBA PLAYWRIGHT');
    await panel.getByRole('button', { name: /Guardar/ }).click();
    const fila = panel.getByRole('row').filter({ hasText: /PRUEBA PLAYWRIGHT/i });
    await expect(fila).toHaveCount(1);

    // Editar
    await fila.getByRole('button', { name: /Editar/ }).click();
    await panel.getByRole('textbox', { name: titulo }).fill('PRUEBA PLAYWRIGHT EDITADA');
    await panel.getByRole('button', { name: /Guardar/ }).click();
    await expect(panel.getByRole('row').filter({ hasText: /PRUEBA PLAYWRIGHT EDITADA/i })).toHaveCount(1);

    // Borrar
    const editada = panel.getByRole('row').filter({ hasText: /PRUEBA PLAYWRIGHT EDITADA/i });
    await editada.getByRole('button', { name: /Eliminar/ }).click();
    await editada.getByRole('button', { name: 'Sí, eliminar' }).click();
    await expect(panel.getByRole('row').filter({ hasText: /PRUEBA PLAYWRIGHT/i })).toHaveCount(0);
    await expect(avisoError(page)).toBeHidden();
  });
}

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
