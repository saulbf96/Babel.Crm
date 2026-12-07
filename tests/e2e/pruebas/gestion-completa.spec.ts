import { test, expect } from '@playwright/test';
import {
  abrirCuenta, admin, captura, cerrarCuenta, comentarioPrueba, elegirTelefono, entrar, entrarComo, fechaEnDias,
  guardarGestion, historial, llenarListas, pestana, entrarComoAdminEnCampanaPrueba, ventana as ventanaPorTitulo,
} from './ayudantes';
import { limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba: lo demás de Gestión.
test.beforeEach(() => limpiarDatosDePrueba());

test('llamada entrante sin contacto', async ({ page }) => {
  const comentario = comentarioPrueba('entrante');
  await entrar(page);
  await abrirCuenta(page);
  await captura(page).getByRole('radio', { name: 'Entrante' }).or(captura(page).getByRole('button', { name: 'Entrante' })).first().click();
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  await guardarGestion(page, comentario);
  await expect(historial(page).getByRole('row').filter({ hasText: comentario })).toContainText('Entrante');
  await cerrarCuenta(page);
});

test('agenda la siguiente llamada y sale en Próximas llamadas', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'No', exact: true }).click();
  await c.getByRole('button', { name: 'No contesta', exact: true }).click();
  await c.getByLabel('Siguiente llamada (opcional)').fill(fechaEnDias(1));
  await c.getByLabel('Hora', { exact: true }).fill('10:30');
  await guardarGestion(page, comentarioPrueba('agenda'));
  await pestana(page, 'Próximas llamadas');
  await expect(historial(page).getByRole('row').filter({ hasText: '10:30' })).toHaveCount(1);
  await cerrarCuenta(page);
});

test('gestión con contacto: la primera opción de cada nivel', async ({ page }) => {
  // Recorre el árbol de tipificación de la campaña con lo primero que ofrece (sin promesa ni pago).
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  // Opciones que NO piden promesa ni pago: se evita "Promesa de pago" y "Reporte de pago"
  const opcion = c.locator('button.opcion.cielo').filter({ hasNotText: /promesa|pago/i }).first();
  await opcion.click();
  // Si abre un segundo nivel, también la primera
  for (let nivel = 0; nivel < 3; nivel++) {
    const siguientes = c.locator('.botones').nth(nivel + 2).locator('button.opcion.cielo');
    if ((await siguientes.count()) === 0) break;
    await siguientes.first().click();
  }
  await llenarListas(c);
  // Preguntas propias de la opción (texto): se contestan con "Prueba"
  const textos = c.locator('input[type="text"]');
  for (let i = 0; i < (await textos.count()); i++) if (await textos.nth(i).isVisible()) await textos.nth(i).fill('Prueba');
  await guardarGestion(page, comentarioPrueba('con contacto'));
  await cerrarCuenta(page);
});

test('agrega un teléfono de referido y luego lo cambia a titular', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const telefonos = page.getByRole('region', { name: 'Teléfonos' });
  await telefonos.getByRole('button', { name: /Agregar teléfono/ }).click();
  let ventana = ventanaPorTitulo(page, 'Agregar teléfono');
  await ventana.getByLabel('Teléfono (10 dígitos)').fill('5599990099');
  await ventana.getByRole('radio', { name: 'Referido' }).or(ventana.getByRole('button', { name: 'Referido' })).first().click();
  await ventana.getByLabel('Parentesco').selectOption({ index: 1 });
  await ventana.getByLabel('Nombre (opcional)').fill('Prueba Playwright');
  await ventana.getByRole('button', { name: 'Agregar' }).click();
  await expect(ventana).toBeHidden();
  await expect(telefonos).toContainText('55 9999 0099');

  await telefonos.getByRole('button', { name: 'Editar de quién es 55 9999 0099' }).click();
  ventana = ventanaPorTitulo(page, '55 9999 0099');
  await ventana.getByRole('radio', { name: 'Titular' }).or(ventana.getByRole('button', { name: 'Titular' })).first().click();
  await ventana.getByRole('button', { name: 'Guardar' }).click();
  await expect(ventana).toBeHidden();
  await cerrarCuenta(page);
});

test('agrega un domicilio y correo', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await pestana(page, 'Domicilios y correo');
  await historial(page).getByRole('button', { name: /Agregar domicilio o correo/ }).click();
  const ventana = ventanaPorTitulo(page, 'Agregar domicilio o correo');
  await ventana.getByLabel('Calle y número').fill('PRUEBA PLAYWRIGHT 123');
  await ventana.getByLabel('Colonia').fill('Centro');
  await ventana.getByLabel('Código postal').fill('06000');
  await ventana.getByLabel('Delegación o municipio').fill('Cuauhtémoc');
  await ventana.getByLabel('Estado').fill('Ciudad de México');
  await ventana.getByLabel('Correo').fill('prueba.playwright@ejemplo.com');
  await ventana.getByRole('button', { name: /Guardar|Agregar/ }).last().click();
  await expect(ventana).toBeHidden();
  await expect(historial(page)).toContainText('PRUEBA PLAYWRIGHT 123');
  await cerrarCuenta(page);
});

test('avisa cuando otro usuario tiene la misma cuenta abierta', async ({ browser }) => {
  // Dos navegadores a la vez: el gestor y el administrador abren la misma cuenta.
  const uno = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  const dos = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entrar(uno);
  await abrirCuenta(uno);
  await entrarComoAdminEnCampanaPrueba(dos);
  await dos.goto('/gestion/nueva');
  await abrirCuenta(dos);
  await expect(dos.getByRole('status').filter({ hasText: /tiene abierta esta cuenta/ })).toBeVisible({ timeout: 15000 });
  await cerrarCuenta(dos);
  await cerrarCuenta(uno);
});

test('receso: lo inicia y regresa a trabajar', async ({ page }) => {
  await entrar(page);
  await page.getByRole('button', { name: /Receso/ }).click();
  await page.getByRole('menuitem').first().click();
  await page.getByRole('button', { name: 'Sí, iniciar receso' }).click();
  await expect(page.getByRole('heading', { name: /Estás en receso/ })).toBeVisible();
  await page.getByRole('button', { name: /Regresar a trabajar/ }).click();
  await expect(page.getByRole('heading', { name: /Estás en receso/ })).toBeHidden();
});

test('abre la calculadora y la nota', async ({ page }) => {
  await entrar(page);
  await page.getByRole('button', { name: 'Calculadora' }).click();
  await page.getByRole('button', { name: 'Cerrar calculadora' }).click();
  await page.getByRole('button', { name: 'Notas' }).click();
  await expect(page.getByRole('region', { name: 'Nota rápida' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar nota' }).click(); // si se queda abierta tapa botones en las demás pruebas
  await expect(page.getByText('No se pudo completar')).toBeHidden();
});
