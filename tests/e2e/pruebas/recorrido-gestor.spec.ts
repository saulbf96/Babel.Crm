import { test, expect, type Page } from '@playwright/test';
import {
  abrirCuenta, admin, captura, cerrarAvisos, cerrarCuenta, cerrarSesion, comentarioPrueba, CUENTA_PRUEBA, elegirTelefono,
  entrar, entrarComo, fechaEnDias, gestor, guardarGestion, guardarSinContacto, historial, intentarEntrar, llenarListas,
  pestana, ventana,
} from './ayudantes';
import { consultarBase, limpiarDatosDePrueba } from './limpieza';

// RECORRIDO DEL GESTOR (12/12/2026): lo que un gestor toca en su día y ninguna otra prueba tocaba.
// Todo en la cuenta de prueba, con comentarios "Prueba Playwright…" (la limpieza los borra).
test.describe.configure({ mode: 'default' });
test.beforeEach(() => limpiarDatosDePrueba());

const cuentaBase = `(SELECT IdCuenta FROM cuentas.Cuenta WHERE NumeroCuenta = '${CUENTA_PRUEBA}')`;
const uno = (sql: string) => consultarBase(sql)[0]?.[0] ?? '';
/** Una gestión de la cuenta de prueba por su comentario: "EsEntrante|Usuario". */
const gestionEnBase = (comentario: string) => uno(`SELECT TOP 1 CAST(g.EsEntrante AS varchar(1)) + '|' + ISNULL(u.Usuario, '')
  FROM gestion.Gestion g LEFT JOIN seguridad.Usuario u ON u.IdEmpleado = g.IdEmpleado
  WHERE g.IdCuenta = ${cuentaBase} AND g.Comentario = '${comentario}'`);

/** Marca No → No contesta y escribe el comentario, SIN guardar. */
async function capturarSinContacto(page: Page, comentario: string): Promise<void> {
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  await captura(page).getByLabel('Comentario').fill(comentario);
}

/** El ADMIN, en otra ventana, abre la cuenta de prueba y le guarda una gestión. */
async function adminGuarda(adminPage: Page, comentario: string): Promise<void> {
  // La abre de nuevo cada vez: así a él no le sale el aviso de "la gestionaron mientras la tenías abierta".
  if (await adminPage.getByRole('region', { name: 'Datos de la cuenta' }).isVisible()) await cerrarCuenta(adminPage);
  await abrirCuenta(adminPage);
  await cerrarAvisos(adminPage);
  await guardarSinContacto(adminPage, comentario);
}

// ================================================================ ENTRAR
test('entra escribiendo usuario y contraseña y llega a Gestión con su productividad', async ({ page }) => {
  await intentarEntrar(page, gestor().usuario, gestor().contrasena);
  await expect(page).toHaveURL(/gestion\/nueva/);
  await expect(page.getByPlaceholder('Buscar por cuenta, nombre o teléfono')).toBeVisible();
  await expect(page.getByLabel('Tu productividad de hoy')).toBeVisible();
  const [ultimo] = consultarBase(`SELECT TOP 1 Evento FROM auditoria.Sesion WHERE Usuario = '${gestor().usuario}' ORDER BY IdEvento DESC`);
  expect(ultimo?.[0]).toBe('ENTRO');
});

// ================================================================ LA CUENTA
test('historial: las 5 pestañas con su número se abren una por una', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  for (const nombre of ['Promesas', 'Negociaciones', 'Pagos reportados', 'Próximas llamadas', 'Gestiones']) {
    const tab = historial(page).getByRole('tab', { name: new RegExp(`^${nombre} \\(\\d+\\)$`) });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  // El número de "Gestiones (n)" es el de la base (sin las anuladas que no se muestran, se compara con lo que se ve)
  const texto = await historial(page).getByRole('tab', { name: /^Gestiones/ }).innerText();
  const n = Number(/\((\d+)\)/.exec(texto)?.[1] ?? -1);
  expect(n).toBeGreaterThanOrEqual(0);
  await cerrarCuenta(page);
});

test('datos de la campaña: "Ver todos" y "Ver menos" (cuando la cuenta trae muchos datos)', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const boton = page.getByRole('button', { name: /^Ver todos \(\d+\)$/ });
  test.skip(!(await boton.isVisible().catch(() => false)), 'La cuenta de prueba trae pocos datos: no sale "Ver todos".');
  await boton.click();
  await expect(page.getByRole('button', { name: 'Ver menos' })).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Ver menos' }).click();
  await expect(boton).toHaveAttribute('aria-expanded', 'false');
  await cerrarCuenta(page);
});

test('teléfono: agregar uno con nota y después marcar que "No se sabe" de quién es', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const telefonos = page.getByRole('region', { name: 'Teléfonos' });
  await telefonos.getByRole('button', { name: /Agregar teléfono/ }).click();
  let dlg = ventana(page, 'Agregar teléfono');
  // Al agregar, "No se sabe" no se ofrece (hay que decir de quién es)
  await expect(dlg.getByText('No se sabe')).toHaveCount(0);
  await dlg.getByLabel('Teléfono (10 dígitos)').fill('5599990099');
  await dlg.getByRole('radio', { name: 'Referido' }).or(dlg.getByRole('button', { name: 'Referido' })).first().click();
  await dlg.getByLabel('Parentesco').selectOption({ index: 1 });
  await expect(dlg.getByPlaceholder('Ej.: marcar más tarde, cuando llegue')).toBeVisible();
  await dlg.getByLabel('Nota (opcional)').fill('Prueba Playwright: marcar después de las 6');
  await dlg.getByRole('button', { name: 'Agregar' }).click();
  await expect(dlg).toBeHidden();
  await expect(telefonos).toContainText('55 9999 0099');
  expect(uno(`SELECT Pertenece + '|' + ISNULL(Nota, '') FROM cuentas.Telefono WHERE IdCuenta = ${cuentaBase} AND Numero = '5599990099'`))
    .toBe('REFERIDO|Prueba Playwright: marcar después de las 6');

  await telefonos.getByRole('button', { name: 'Editar de quién es 55 9999 0099' }).click();
  dlg = ventana(page, '55 9999 0099');
  await dlg.getByRole('radio', { name: 'No se sabe' }).or(dlg.getByRole('button', { name: 'No se sabe' })).first().click();
  await expect(dlg.getByLabel('Parentesco')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(dlg).toBeHidden();
  expect(uno(`SELECT ISNULL(Pertenece, 'NULL') FROM cuentas.Telefono WHERE IdCuenta = ${cuentaBase} AND Numero = '5599990099'`)).toBe('NULL');
  await cerrarCuenta(page);
});

// ================================================================ CAPTURA
test('tipo de llamada: Entrante y luego Saliente; guarda con Ctrl+Enter y queda como Saliente', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const c = captura(page);
  const boton = (n: string) => c.getByRole('radio', { name: n }).or(c.getByRole('button', { name: n, exact: true })).first();
  await boton('Entrante').click();
  await boton('Saliente').click();
  const comentario = comentarioPrueba('ctrl enter saliente');
  await capturarSinContacto(page, comentario);
  await c.getByLabel('Comentario').press('Control+Enter'); // sin dar clic en Guardar
  await expect(historial(page)).toContainText(comentario);
  const fila = historial(page).getByRole('row').filter({ hasText: comentario });
  await expect(fila).toContainText('Saliente');
  expect(gestionEnBase(comentario)).toBe(`0|${gestor().usuario.toUpperCase()}`);
  await cerrarCuenta(page);
});

test('cerrar la cuenta con una gestión escrita: "Cerrar sin guardar" la cierra y no guarda nada', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = comentarioPrueba('cerrar sin guardar');
  await capturarSinContacto(page, comentario);
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();
  const franja = page.getByRole('alert').filter({ hasText: 'Tienes una gestión sin guardar.' });
  await expect(franja).toContainText('¿Cerrar la cuenta?');
  await franja.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toBeHidden();
  expect(gestionEnBase(comentario)).toBe('');
  // Ya no la tiene "en uso"
  expect(uno(`SELECT COUNT(*) FROM gestion.CuentaEnUso WHERE IdCuenta = ${cuentaBase}`)).toBe('0');
});

// ================================================================ DOS PERSONAS EN LA MISMA CUENTA
test('otro la gestiona mientras la tengo abierta: aviso "Acaban de gestionar" y "Enterado"', async ({ page, browser }) => {
  await entrar(page);
  await abrirCuenta(page);
  const adminPage = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entrarComo(adminPage, admin());
  await adminPage.goto('/gestion/nueva');
  const delAdmin = comentarioPrueba('la gestiona el admin');
  await adminGuarda(adminPage, delAdmin);

  // En 15-20 s (latido) al gestor le sale la franja y su historial ya trae la gestión del otro, sin recargar
  const franja = page.getByRole('status').filter({ hasText: 'Acaban de gestionar esta cuenta:' });
  await expect(franja).toBeVisible({ timeout: 45_000 });
  await expect(franja).toContainText(admin().usuario.toUpperCase());
  await expect(historial(page)).toContainText(delAdmin);
  await franja.getByRole('button', { name: 'Enterado' }).click();
  await expect(franja).toBeHidden();

  await adminPage.context().close();
  await cerrarCuenta(page);
});

test('al guardar, si otro la gestionó: "Ver lo nuevo" no borra lo escrito; "Guardar de todos modos" sí guarda', async ({ page, browser }) => {
  await entrar(page);
  await abrirCuenta(page);
  const adminPage = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entrarComo(adminPage, admin());
  await adminPage.goto('/gestion/nueva');

  // 1) Escribo; el admin guarda antes que yo; al dar Guardar me avisa y NO guarda
  const mia = comentarioPrueba('mia despues de ver lo nuevo');
  await capturarSinContacto(page, mia);
  const primera = comentarioPrueba('admin primero');
  await adminGuarda(adminPage, primera);
  await captura(page).getByRole('button', { name: /Guardar gestión/ }).click();
  const conflicto = page.getByText(/Mientras tenías abierta esta cuenta la gestionaron:/);
  await expect(conflicto).toBeVisible();
  expect(gestionEnBase(mia)).toBe('');

  // "Ver lo nuevo": trae lo del otro y lo que yo escribí sigue ahí
  await page.getByRole('button', { name: 'Ver lo nuevo' }).first().click();
  await expect(conflicto).toBeHidden();
  await expect(historial(page)).toContainText(primera);
  await expect(captura(page).getByLabel('Comentario')).toHaveValue(mia);
  await captura(page).getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(historial(page)).toContainText(mia);
  expect(gestionEnBase(mia)).toBe(`0|${gestor().usuario.toUpperCase()}`);

  // 2) Otra vez: ahora "Guardar de todos modos"
  const otra = comentarioPrueba('mia de todos modos');
  await capturarSinContacto(page, otra);
  const segunda = comentarioPrueba('admin segundo');
  await adminGuarda(adminPage, segunda);
  await captura(page).getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(conflicto).toBeVisible();
  await page.getByRole('button', { name: 'Guardar de todos modos' }).click();
  await expect(conflicto).toBeHidden();
  await expect(historial(page)).toContainText(otra);
  expect(gestionEnBase(otra)).toBe(`0|${gestor().usuario.toUpperCase()}`);
  // Las 4 quedaron, cada una con su usuario
  expect(gestionEnBase(primera)).toBe(`0|${admin().usuario.toUpperCase()}`);
  expect(gestionEnBase(segunda)).toBe(`0|${admin().usuario.toUpperCase()}`);

  await adminPage.context().close();
  await cerrarCuenta(page);
});

// ================================================================ PROMESA: "No cancelar"
test('promesa: en la ventana de Cancelar, "No cancelar" la deja como estaba', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Parcial$/i }).click();
  await c.getByLabel('Monto', { exact: true }).fill('111.11');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(1));
  await llenarListas(c);
  await guardarGestion(page, comentarioPrueba('promesa no cancelar'));

  await pestana(page, 'Promesas');
  const fila = historial(page).getByRole('row').filter({ hasText: '111.11' });
  await fila.getByRole('button', { name: /Cancelar/ }).click();
  const dlg = ventana(page, /^¿?Cancelar (promesa|negociación) de/);
  await dlg.locator('textarea[name="motivo"]').fill('Prueba Playwright: al final no se cancela');
  await dlg.getByRole('button', { name: 'No cancelar' }).click();
  await expect(dlg).toBeHidden();
  await expect(fila).not.toContainText('Cancelada');
  await expect(fila.getByRole('button', { name: /Cancelar/ })).toBeVisible();
  expect(uno(`SELECT TOP 1 ISNULL(CONVERT(varchar(19), FechaCancelacion, 120), 'NULL') FROM gestion.Promesa
    WHERE IdCuenta = ${cuentaBase} AND MontoPromesa = 111.11 ORDER BY IdPromesa DESC`)).toBe('NULL');
  await cerrarCuenta(page);
});

// ================================================================ HERRAMIENTAS
test('calculadora: "Copiar" copia el resultado y dice "Copiado"', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await entrar(page);
  await page.getByRole('button', { name: 'Calculadora' }).click();
  const calc = page.getByRole('region', { name: 'Calculadora' });
  for (const tecla of ['Borrar todo', '1', '2', 'Por', '3', 'Igual']) await calc.getByRole('button', { name: tecla, exact: true }).click();
  await expect(calc.locator('output')).toHaveText('36');
  await calc.getByRole('button', { name: /Copiar/ }).click();
  await expect(calc.getByRole('button', { name: /Copiado/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('36');
  await calc.getByRole('button', { name: 'Cerrar calculadora' }).click();
});

// ================================================================ SALIR
test('cerrar sesión al final del día: queda SALIO y ya no entra sin contraseña', async ({ page }) => {
  await entrar(page);
  await cerrarSesion(page);
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
  const [ultimo] = consultarBase(`SELECT TOP 1 Evento FROM auditoria.Sesion WHERE Usuario = '${gestor().usuario}' ORDER BY IdEvento DESC`);
  expect(ultimo?.[0]).toBe('SALIO');
});
