import { test, expect, type Locator, type Page } from '@playwright/test';
import { abrirCuenta, admin, asegurarCampanaPrueba, cerrarAvisos, cerrarCuenta, elegirEnLista, entrarComo, ventana } from './ayudantes';
import { consultarBase, guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

// CICLO COMPLETO DE CAMPAÑAS, LAYOUTS Y CARGAS (11/12/2026, pedido del usuario: "todo de inicio a fin").
// Tres campañas propias "ZZ PLAYWRIGHT CICLO A/B/C <sello>", cada una con su layout distinto, y en cada paso se revisa
// la BASE (no solo la pantalla):
//   - el archivo tiene que coincidir con el layout vigente: con columnas de más o de menos se rechaza y no cambia nada;
//     el orden de las columnas y las mayúsculas no importan;
//   - editar el layout crea una versión nueva; desde ahí el archivo viejo ya no entra;
//   - lo vigente (cuentas.Cuenta) se reemplaza con cada carga, pero el historial (cargas.CargaCuenta) conserva todo;
//   - la cuenta que no viene se desactiva (solo consulta) y si vuelve a venir se reactiva con la MISMA cuenta;
//   - si editan el layout entre "Revisar archivo" y "Confirmar", la carga se rechaza;
//   - el mismo número de cuenta en dos campañas son dos cuentas distintas;
//   - nunca se hace ALTER TABLE: los campos de cada campaña van en DatosCarga.
// La limpieza borra las campañas ZZ PLAYWRIGHT con todo lo suyo al empezar la siguiente corrida.
test.describe.configure({ mode: 'serial' });

const { sello: SELLO } = leerEstado('campanas-ciclo-sello', { sello: String(Date.now()).slice(-6) });
guardarEstado('campanas-ciclo-sello', { sello: SELLO });
const A = `ZZ PLAYWRIGHT CICLO A ${SELLO}`;
const B = `ZZ PLAYWRIGHT CICLO B ${SELLO}`;
const C = `ZZ PLAYWRIGHT CICLO C ${SELLO}`;
const CTA = (n: number) => `1-77-7777-${String(n).padStart(6, '0')}`;
const TEL = (n: number) => `55777700${String(n).padStart(2, '0')}`;

test.beforeAll(() => limpiarUnaVez('campanas-ciclo'));

// ---------------------------------------------------------------- ayudas
const q = (sql: string) => consultarBase(sql);
const uno = (sql: string) => q(sql)[0]?.[0] ?? '';
const idCampana = (nombre: string) => uno(`SELECT IdCampana FROM campanas.Campana WHERE Nombre = '${nombre}'`);
const cuentasActivas = (nombre: string) =>
  Number(uno(`SELECT COUNT(*) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(nombre)} AND Activo = 1`));
const cargasDe = (nombre: string) => Number(uno(`SELECT COUNT(*) FROM cargas.Carga WHERE IdCampana = ${idCampana(nombre)}`));
const dato = (nombre: string, cuenta: string, campo: string) =>
  uno(`SELECT ISNULL(JSON_VALUE(DatosCarga, '$.${campo}'), '(no está)') FROM cuentas.Cuenta
       WHERE IdCampana = ${idCampana(nombre)} AND NumeroCuenta = '${cuenta}'`);

function csv(nombre: string, filas: string[][]) {
  return { name: nombre, mimeType: 'text/csv', buffer: Buffer.from(filas.map((f) => f.join(',')).join('\r\n'), 'utf-8') };
}

async function entrarAdmin(page: Page): Promise<void> {
  await entrarComo(page, admin());
}

async function irACampanas(page: Page): Promise<void> {
  await entrarAdmin(page);
  await page.goto('/administracion/campanas');
  await expect(page.getByRole('heading', { name: 'Campañas', level: 1 })).toBeVisible();
  await page.locator('mat-button-toggle', { hasText: 'Todas' }).click();
}

const filaCampana = (page: Page, nombre: string) =>
  page.getByRole('row').filter({ has: page.getByRole('cell', { name: nombre, exact: true }) });

type Columna = [columna: string, destino: string, tipo?: string];

/** Llena las columnas del layout a partir de la fila `desde` (las de antes se quedan como están). */
async function llenarColumnas(dlg: Locator, columnas: Columna[], desde = 0): Promise<void> {
  for (let i = 0; i < columnas.length; i++) {
    await dlg.getByRole('button', { name: /Agregar columna/ }).click();
    const [columna, destino, tipo] = columnas[i];
    await dlg.getByRole('textbox', { name: 'Columna en el archivo' }).nth(desde + i).fill(columna);
    await dlg.getByRole('combobox', { name: 'A dónde va' }).nth(desde + i).selectOption(destino);
    if (tipo) await dlg.getByRole('combobox', { name: 'Tipo de dato' }).nth(desde + i).selectOption(tipo);
  }
}

/** Crea la campaña y en la ventana de layout que se abre sola le arma su versión 1. */
async function crearCampanaConLayout(page: Page, nombre: string, columnas: Columna[]): Promise<void> {
  await irACampanas(page);
  await page.getByRole('button', { name: /Nueva campaña/ }).click();
  const nueva = ventana(page, 'Nueva campaña');
  await nueva.getByLabel('Nombre de la campaña').fill(nombre);
  await nueva.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(page.getByText(`Campaña ${nombre} creada.`, { exact: false })).toBeVisible();
  const dlg = ventana(page, `Layout de ${nombre}`);
  await expect(dlg).toBeVisible();
  await llenarColumnas(dlg, columnas);
  await expect(dlg.getByText(`${columnas.length} columnas`)).toBeVisible();
  await dlg.getByRole('button', { name: /Guardar layout/ }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 2000);
}

/** Abre el layout vigente para editarlo. */
async function abrirLayout(page: Page, nombre: string): Promise<Locator> {
  await irACampanas(page);
  await filaCampana(page, nombre).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${nombre}`);
  await expect(dlg).toBeVisible();
  return dlg;
}

async function guardarVersion(page: Page, dlg: Locator, version: number): Promise<void> {
  await dlg.getByRole('button', { name: new RegExp(`Guardar versión ${version}`) }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 2000);
}

/** Sube el archivo y pulsa "Revisar archivo" (sin esperar resultado). */
async function subir(page: Page, campana: string, archivo: ReturnType<typeof csv>): Promise<void> {
  await entrarAdmin(page);
  await page.goto('/administracion/carga-asignaciones');
  await elegirEnLista(page, 'Campaña', campana);
  await page.locator('input[type="file"]').first().setInputFiles(archivo);
  await page.getByRole('button', { name: /Revisar archivo/ }).click();
}

const vistaPrevia = (page: Page) =>
  page.locator('section.tarjeta').filter({ has: page.getByRole('heading', { name: 'Revisa antes de confirmar' }) });

async function revisar(page: Page, campana: string, archivo: ReturnType<typeof csv>): Promise<Locator> {
  await subir(page, campana, archivo);
  const previa = vistaPrevia(page);
  await expect(previa).toBeVisible({ timeout: 60_000 });
  return previa;
}

async function confirmar(page: Page, previa: Locator): Promise<void> {
  const masiva = previa.getByRole('checkbox', { name: /Sí, es el archivo correcto/ });
  if (await masiva.isVisible()) await masiva.check();
  await previa.getByRole('button', { name: /Confirmar carga/ }).click();
  await expect(page.getByRole('heading', { name: 'Carga aplicada' })).toBeVisible({ timeout: 60_000 });
}

async function cargar(page: Page, campana: string, archivo: ReturnType<typeof csv>): Promise<void> {
  await confirmar(page, await revisar(page, campana, archivo));
}

/** El archivo no coincide con el layout: aviso con lo que falta/sobra, sin vista previa y SIN tocar la base. */
async function rechazado(page: Page, campana: string, archivo: ReturnType<typeof csv>, ...textos: (string | RegExp)[]): Promise<void> {
  const antes = { cargas: cargasDe(campana), activas: cuentasActivas(campana) };
  await subir(page, campana, archivo);
  const aviso = page.locator('.aviso-ventana').filter({ hasText: 'no coincide con el layout' });
  await expect(aviso).toBeVisible({ timeout: 30_000 });
  for (const t of textos) await expect(aviso).toContainText(t);
  await expect(vistaPrevia(page)).toHaveCount(0);
  await cerrarAvisos(page);
  expect(cargasDe(campana)).toBe(antes.cargas);
  expect(cuentasActivas(campana)).toBe(antes.activas);
}

// ---------------------------------------------------------------- layouts de cada campaña
const LAYOUT_A: Columna[] = [
  ['CUENTA', 'LLAVE'], ['NOMBRE', 'NOMBRE'], ['SALDO', 'SALDO', 'DECIMAL'], ['TELEFONO', 'TELEFONO'], ['PRODUCTO', 'ADICIONAL'],
];
const LAYOUT_B: Columna[] = [
  ['ID_CLIENTE', 'LLAVE'], ['CLIENTE', 'NOMBRE'], ['ADEUDO', 'SALDO', 'DECIMAL'], ['CELULAR', 'TELEFONO'],
  ['SUCURSAL', 'ADICIONAL'], ['PLAZO', 'ADICIONAL'],
];
const LAYOUT_C: Columna[] = [['CUENTA', 'LLAVE'], ['NOMBRE', 'NOMBRE']];

const A_V1 = (filas: string[][]) => csv('ciclo-a-v1.csv', [['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'PRODUCTO'], ...filas]);
const A_V2 = (filas: string[][]) => csv('ciclo-a-v2.csv', [['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'ZONA'], ...filas]);

// ================================================================ 1. CREAR
test('1. crea tres campañas, cada una con su layout distinto (versión 1)', async ({ page }) => {
  await crearCampanaConLayout(page, A, LAYOUT_A);
  await crearCampanaConLayout(page, B, LAYOUT_B);
  await crearCampanaConLayout(page, C, LAYOUT_C);

  await irACampanas(page);
  await expect(filaCampana(page, A)).toContainText('v1');
  await expect(filaCampana(page, A)).toContainText('5 columnas');
  await expect(filaCampana(page, B)).toContainText('6 columnas');
  await expect(filaCampana(page, C)).toContainText('2 columnas');

  // En la base: un layout vigente por campaña, con sus campos como FILAS (no se crearon tablas ni columnas).
  for (const [nombre, columnas] of [[A, 5], [B, 6], [C, 2]] as const) {
    const [version, campos] = q(`SELECT l.Version, (SELECT COUNT(*) FROM campanas.LayoutCampo f WHERE f.IdLayout = l.IdLayout)
      FROM campanas.Layout l WHERE l.IdCampana = ${idCampana(nombre)} AND l.EsVigente = 1`)[0];
    expect(version).toBe('1');
    expect(Number(campos)).toBe(columnas);
  }
  expect(uno(`SELECT COUNT(*) FROM sys.tables WHERE name LIKE '%CICLO%' OR name LIKE '%${SELLO}%'`)).toBe('0');
});

// ================================================================ 2. PRIMERA CARGA EN CADA UNA
test('2. primera carga en las tres; el mismo número de cuenta en A y B son dos cuentas distintas', async ({ page }) => {
  guardarEstado('campanas-ciclo-desde', { desde: uno(`SELECT CONVERT(varchar(23), SYSDATETIME(), 121)`) });
  await cargar(page, A, A_V1([
    [CTA(1), 'CLIENTE A UNO', '1000.00', TEL(1), 'TARJETA'],
    [CTA(2), 'CLIENTE A DOS', '2000.50', TEL(2), 'PRESTAMO'],
    [CTA(3), 'CLIENTE A TRES', '3000.00', TEL(3), 'TARJETA'],
  ]));
  await cargar(page, B, csv('ciclo-b-v1.csv', [
    ['ID_CLIENTE', 'CLIENTE', 'ADEUDO', 'CELULAR', 'SUCURSAL', 'PLAZO'],
    [CTA(1), 'CLIENTE B UNO', '500.00', TEL(11), 'CENTRO', '12'],
    [CTA(21), 'CLIENTE B DOS', '600.00', TEL(12), 'NORTE', '24'],
  ]));
  await cargar(page, C, csv('ciclo-c-v1.csv', [['CUENTA', 'NOMBRE'], [CTA(31), 'CLIENTE C UNO']]));

  expect(cuentasActivas(A)).toBe(3);
  expect(cuentasActivas(B)).toBe(2);
  expect(cuentasActivas(C)).toBe(1);

  // Los campos propios de cada campaña quedan en DatosCarga.
  expect(dato(A, CTA(1), 'PRODUCTO')).toBe('TARJETA');
  expect(dato(B, CTA(1), 'SUCURSAL')).toBe('CENTRO');
  expect(dato(B, CTA(1), 'PLAZO')).toBe('12');

  // Mismo número en A y B: dos cuentas, cada una con su nombre, saldo y teléfono.
  const mismas = q(`SELECT ca.Nombre, c.NombreCliente, CAST(c.Saldo AS decimal(18,2)) FROM cuentas.Cuenta c
    JOIN campanas.Campana ca ON ca.IdCampana = c.IdCampana WHERE c.NumeroCuenta = '${CTA(1)}' AND ca.Nombre LIKE 'ZZ PLAYWRIGHT CICLO%${SELLO}'
    ORDER BY ca.Nombre`);
  expect(mismas).toEqual([[A, 'CLIENTE A UNO', '1000.00'], [B, 'CLIENTE B UNO', '500.00']]);
  expect(uno(`SELECT COUNT(*) FROM cuentas.Telefono t JOIN cuentas.Cuenta c ON c.IdCuenta = t.IdCuenta
    WHERE c.IdCampana = ${idCampana(A)} AND t.Activo = 1`)).toBe('3');

  await irACampanas(page);
  await expect(filaCampana(page, A).getByRole('cell').nth(4)).toHaveText('3');
  await expect(filaCampana(page, B).getByRole('cell').nth(4)).toHaveText('2');
});

// ================================================================ 3. ARCHIVOS QUE NO COINCIDEN
test('3. archivo con una columna de MÁS: se rechaza, dice cuál sobra y no cambia nada', async ({ page }) => {
  await rechazado(page, A, csv('ciclo-a-sobra.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'PRODUCTO', 'COLOR'],
    [CTA(1), 'CLIENTE A UNO', '1000.00', TEL(1), 'TARJETA', 'ROJO'],
  ]), 'Sobran 1: COLOR', 'edita el layout');
});

test('4. archivo al que le FALTA una columna: se rechaza, dice cuál falta y no cambia nada', async ({ page }) => {
  await rechazado(page, A, csv('ciclo-a-falta.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO'],
    [CTA(1), 'CLIENTE A UNO', '1000.00', TEL(1)],
  ]), 'Faltan 1: PRODUCTO');
});

test('5. el layout de OTRA campaña no sirve: el archivo de B en la campaña A se rechaza', async ({ page }) => {
  await rechazado(page, A, csv('ciclo-b-en-a.csv', [
    ['ID_CLIENTE', 'CLIENTE', 'ADEUDO', 'CELULAR', 'SUCURSAL', 'PLAZO'],
    [CTA(1), 'CLIENTE B UNO', '500.00', TEL(11), 'CENTRO', '12'],
  ]), /Faltan 5/, /Sobran 6/);
});

test('6. columnas en otro orden y en minúsculas SÍ coinciden (se revisa y se cancela sin cambiar nada)', async ({ page }) => {
  const antes = cuentasActivas(A);
  const previa = await revisar(page, A, csv('ciclo-a-orden.csv', [
    ['producto', 'telefono', 'cuenta', 'saldo', 'nombre'],
    ['TARJETA', TEL(1), CTA(1), '1000.00', 'CLIENTE A UNO'],
    ['PRESTAMO', TEL(2), CTA(2), '2000.50', 'CLIENTE A DOS'],
    ['TARJETA', TEL(3), CTA(3), '3000.00', 'CLIENTE A TRES'],
  ]));
  await expect(previa).toContainText('layout v1');
  await previa.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page.getByText('Carga cancelada. No se cambió ninguna cuenta.')).toBeVisible();
  await cerrarAvisos(page);
  expect(cuentasActivas(A)).toBe(antes);
  expect(uno(`SELECT TOP 1 Estatus FROM cargas.Carga WHERE IdCampana = ${idCampana(A)} ORDER BY IdCarga DESC`)).toBe('CANCELADA');
});

// ================================================================ 4. EDITAR EL LAYOUT
test('7. edita el layout de A: quita PRODUCTO y agrega ZONA → versión 2 (la 1 queda guardada)', async ({ page }) => {
  const dlg = await abrirLayout(page, A);
  const columnas = dlg.getByRole('textbox', { name: 'Columna en el archivo' });
  await expect(columnas).toHaveCount(5);
  await expect(columnas.nth(4)).toHaveValue('PRODUCTO');
  await dlg.getByRole('button', { name: 'Quitar', exact: true }).nth(4).click();
  await expect(columnas).toHaveCount(4);
  await llenarColumnas(dlg, [['ZONA', 'ADICIONAL']], 4);
  await guardarVersion(page, dlg, 2);

  await irACampanas(page);
  await expect(filaCampana(page, A)).toContainText('v2');
  const versiones = q(`SELECT l.Version, CAST(l.EsVigente AS int) FROM campanas.Layout l WHERE l.IdCampana = ${idCampana(A)} ORDER BY l.Version`);
  expect(versiones).toEqual([['1', '0'], ['2', '1']]);
  // La versión 1 sigue teniendo PRODUCTO; la 2 tiene ZONA y ya no PRODUCTO.
  const campos = (v: number) => q(`SELECT f.Columna FROM campanas.LayoutCampo f JOIN campanas.Layout l ON l.IdLayout = f.IdLayout
    WHERE l.IdCampana = ${idCampana(A)} AND l.Version = ${v} ORDER BY f.Columna`).map((f) => f[0]);
  expect(campos(1)).toContain('PRODUCTO');
  expect(campos(2)).toContain('ZONA');
  expect(campos(2)).not.toContain('PRODUCTO');
});

test('8. con el layout nuevo, el archivo de la versión 1 ya no entra', async ({ page }) => {
  await rechazado(page, A, A_V1([[CTA(1), 'CLIENTE A UNO', '1000.00', TEL(1), 'TARJETA']]),
    'versión 2', 'Faltan 1: ZONA', 'Sobran 1: PRODUCTO');
});

// ================================================================ 5. CARGAR CON EL LAYOUT NUEVO
test('9. carga con la versión 2: actualiza, da de alta, desactiva la que no vino; lo vigente cambia y el historial NO se pierde', async ({ page }) => {
  const idCuenta1 = uno(`SELECT IdCuenta FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(1)}'`);
  await cargar(page, A, A_V2([
    [CTA(1), 'CLIENTE A UNO', '800.00', TEL(1), 'NORTE'], // baja su saldo
    [CTA(2), 'CLIENTE A DOS', '2000.50', TEL(2), 'SUR'],
    [CTA(4), 'CLIENTE A CUATRO', '4000.00', TEL(4), 'CENTRO'], // nueva
    // la 3 NO viene: se desactiva
  ]));

  // Lo vigente: misma fila (mismo IdCuenta), datos de hoy; PRODUCTO ya no está, ZONA sí.
  const [id, saldo] = q(`SELECT IdCuenta, CAST(Saldo AS decimal(18,2)) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(1)}'`)[0];
  expect(id).toBe(idCuenta1);
  expect(saldo).toBe('800.00');
  expect(dato(A, CTA(1), 'ZONA')).toBe('NORTE');
  expect(dato(A, CTA(1), 'PRODUCTO')).toBe('(no está)');

  // Altas y bajas.
  expect(cuentasActivas(A)).toBe(3);
  expect(uno(`SELECT CAST(Activo AS int) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(3)}'`)).toBe('0');
  expect(uno(`SELECT CAST(Activo AS int) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(4)}'`)).toBe('1');
  expect(uno(`SELECT COUNT(*) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)}`)).toBe('4'); // nada se borró

  // El historial: la carga de la versión 1 sigue con PRODUCTO; la de la versión 2 con ZONA.
  const historial = q(`SELECT k.VersionLayout, ISNULL(JSON_VALUE(s.Datos, '$.PRODUCTO'), '-'), ISNULL(JSON_VALUE(s.Datos, '$.ZONA'), '-')
    FROM cargas.CargaCuenta s JOIN cargas.Carga k ON k.IdCarga = s.IdCarga
    WHERE k.IdCampana = ${idCampana(A)} AND k.Estatus = 'APLICADA' AND s.NumeroCuenta = '${CTA(1)}' ORDER BY k.IdCarga`);
  expect(historial).toEqual([['1', 'TARJETA', '-'], ['2', '-', 'NORTE']]);
});

test('10. la cuenta que no vino se abre solo para consultar (franja) y se ve su historial', async ({ page }) => {
  await entrarAdmin(page);
  await asegurarCampanaPrueba(page, A);
  await page.goto('/gestion/nueva');
  await abrirCuenta(page, CTA(3));
  await expect(page.getByRole('alert').filter({ hasText: 'ya no viene en la asignación de hoy' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Historial de la cuenta' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Registrar gestión' }).getByRole('button', { name: /Guardar gestión/ })).toHaveCount(0);
  await cerrarCuenta(page);
  await asegurarCampanaPrueba(page);
});

test('11. si la cuenta vuelve a venir, se reactiva: la MISMA cuenta, con sus datos nuevos', async ({ page }) => {
  const id3 = uno(`SELECT IdCuenta FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(3)}'`);
  await cargar(page, A, A_V2([
    [CTA(1), 'CLIENTE A UNO', '800.00', TEL(1), 'NORTE'],
    [CTA(2), 'CLIENTE A DOS', '2000.50', TEL(2), 'SUR'],
    [CTA(3), 'CLIENTE A TRES', '2500.00', TEL(3), 'OESTE'],
    [CTA(4), 'CLIENTE A CUATRO', '4000.00', TEL(4), 'CENTRO'],
  ]));
  const [id, activo, zona] = q(`SELECT IdCuenta, CAST(Activo AS int), JSON_VALUE(DatosCarga, '$.ZONA') FROM cuentas.Cuenta
    WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(3)}'`)[0];
  expect([id, activo, zona]).toEqual([id3, '1', 'OESTE']);
  expect(cuentasActivas(A)).toBe(4);
  expect(uno(`SELECT TOP 1 Reactivadas FROM cargas.Carga WHERE IdCampana = ${idCampana(A)} AND Estatus = 'APLICADA' ORDER BY IdCarga DESC`)).toBe('1');
});

// ================================================================ 6. CAMBIAN EL LAYOUT A MEDIA CARGA
test('12. si editan el layout entre "Revisar archivo" y "Confirmar", la carga se rechaza y no cambia nada', async ({ page }) => {
  const previa = await revisar(page, B, csv('ciclo-b-v1-otra.csv', [
    ['ID_CLIENTE', 'CLIENTE', 'ADEUDO', 'CELULAR', 'SUCURSAL', 'PLAZO'],
    [CTA(1), 'CLIENTE B UNO', '450.00', TEL(11), 'CENTRO', '12'],
    [CTA(21), 'CLIENTE B DOS', '600.00', TEL(12), 'NORTE', '24'],
    [CTA(22), 'CLIENTE B TRES', '700.00', TEL(13), 'SUR', '6'],
  ]));
  await expect(previa).toContainText('layout v1');

  // Mientras, en otra pestaña, alguien le agrega ESTADO al layout de B (versión 2).
  const otra = await page.context().newPage();
  const dlg = await abrirLayout(otra, B);
  await llenarColumnas(dlg, [['ESTADO', 'ADICIONAL']], 6);
  await guardarVersion(otra, dlg, 2);
  await otra.close();

  const antes = { activas: cuentasActivas(B), saldo: uno(`SELECT CAST(Saldo AS decimal(18,2)) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(B)} AND NumeroCuenta = '${CTA(1)}'`) };
  const masiva = previa.getByRole('checkbox', { name: /Sí, es el archivo correcto/ });
  if (await masiva.isVisible()) await masiva.check();
  await previa.getByRole('button', { name: /Confirmar carga/ }).click();
  await expect(page.locator('.aviso-ventana').filter({ hasText: 'El layout de la campaña cambió' })).toBeVisible({ timeout: 30_000 });
  await cerrarAvisos(page);
  // Esa carga ya no sirve: queda CANCELADA (no "sin confirmar") y la pantalla deja subir el archivo nuevo.
  expect(uno(`SELECT TOP 1 Estatus FROM cargas.Carga WHERE IdCampana = ${idCampana(B)} ORDER BY IdCarga DESC`)).toBe('CANCELADA');
  await expect(vistaPrevia(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Seleccionar archivo/ })).toBeEnabled();
  expect(cuentasActivas(B)).toBe(antes.activas);
  expect(uno(`SELECT CAST(Saldo AS decimal(18,2)) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(B)} AND NumeroCuenta = '${CTA(1)}'`)).toBe(antes.saldo);
});

test('13. B se vuelve a cargar con su versión 2 (con ESTADO) y entra bien', async ({ page }) => {
  await cargar(page, B, csv('ciclo-b-v2.csv', [
    ['ID_CLIENTE', 'CLIENTE', 'ADEUDO', 'CELULAR', 'SUCURSAL', 'PLAZO', 'ESTADO'],
    [CTA(1), 'CLIENTE B UNO', '450.00', TEL(11), 'CENTRO', '12', 'JALISCO'],
    [CTA(21), 'CLIENTE B DOS', '600.00', TEL(12), 'NORTE', '24', 'NUEVO LEON'],
    [CTA(22), 'CLIENTE B TRES', '700.00', TEL(13), 'SUR', '6', 'YUCATAN'],
  ]));
  expect(cuentasActivas(B)).toBe(3);
  expect(dato(B, CTA(1), 'ESTADO')).toBe('JALISCO');
  expect(uno(`SELECT CAST(Saldo AS decimal(18,2)) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(B)} AND NumeroCuenta = '${CTA(1)}'`)).toBe('450.00');
  // La cuenta con el mismo número en A no se tocó.
  expect(uno(`SELECT CAST(Saldo AS decimal(18,2)) FROM cuentas.Cuenta WHERE IdCampana = ${idCampana(A)} AND NumeroCuenta = '${CTA(1)}'`)).toBe('800.00');
});

// ================================================================ 7. VARIAS VERSIONES SEGUIDAS
test('14. C: agrega campos (v2), luego quita uno (v3); cada versión pide su archivo y la última manda', async ({ page }) => {
  let dlg = await abrirLayout(page, C);
  await llenarColumnas(dlg, [['SALDO', 'SALDO', 'DECIMAL'], ['COLOR', 'ADICIONAL'], ['TALLA', 'ADICIONAL']], 2);
  await guardarVersion(page, dlg, 2);
  await cargar(page, C, csv('ciclo-c-v2.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'COLOR', 'TALLA'],
    [CTA(31), 'CLIENTE C UNO', '100.00', 'AZUL', 'M'],
    [CTA(32), 'CLIENTE C DOS', '200.00', 'ROJO', 'G'],
  ]));
  expect(dato(C, CTA(31), 'COLOR')).toBe('AZUL');

  dlg = await abrirLayout(page, C);
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' }).nth(3)).toHaveValue('COLOR');
  await dlg.getByRole('button', { name: 'Quitar', exact: true }).nth(3).click(); // quita COLOR
  await guardarVersion(page, dlg, 3);

  await rechazado(page, C, csv('ciclo-c-v2-otra.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'COLOR', 'TALLA'], [CTA(31), 'CLIENTE C UNO', '100.00', 'AZUL', 'M'],
  ]), 'versión 3', 'Sobran 1: COLOR');
  await cargar(page, C, csv('ciclo-c-v3.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TALLA'],
    [CTA(31), 'CLIENTE C UNO', '150.00', 'CH'],
    [CTA(32), 'CLIENTE C DOS', '200.00', 'G'],
  ]));
  expect(dato(C, CTA(31), 'COLOR')).toBe('(no está)');
  expect(dato(C, CTA(31), 'TALLA')).toBe('CH');
  // Tres versiones guardadas, solo la 3 vigente; cada carga aplicada dice con qué versión se hizo.
  expect(q(`SELECT Version, CAST(EsVigente AS int) FROM campanas.Layout WHERE IdCampana = ${idCampana(C)} ORDER BY Version`))
    .toEqual([['1', '0'], ['2', '0'], ['3', '1']]);
  expect(q(`SELECT VersionLayout FROM cargas.Carga WHERE IdCampana = ${idCampana(C)} AND Estatus = 'APLICADA' ORDER BY IdCarga`).map((f) => f[0]))
    .toEqual(['1', '2', '3']);
  // El color de la carga v2 sigue en el historial.
  expect(uno(`SELECT JSON_VALUE(s.Datos, '$.COLOR') FROM cargas.CargaCuenta s JOIN cargas.Carga k ON k.IdCarga = s.IdCarga
    WHERE k.IdCampana = ${idCampana(C)} AND k.VersionLayout = 2 AND k.Estatus = 'APLICADA' AND s.NumeroCuenta = '${CTA(31)}'`)).toBe('AZUL');
});

// ================================================================ 8. RESUMEN
test('15. la lista de campañas muestra la versión vigente y las cuentas activas de cada una', async ({ page }) => {
  await irACampanas(page);
  await expect(filaCampana(page, A)).toContainText('v2');
  await expect(filaCampana(page, B)).toContainText('v2');
  await expect(filaCampana(page, C)).toContainText('v3');
  await expect(filaCampana(page, A).getByRole('cell').nth(4)).toHaveText('4');
  await expect(filaCampana(page, B).getByRole('cell').nth(4)).toHaveText('3');
  await expect(filaCampana(page, C).getByRole('cell').nth(4)).toHaveText('2');
  // Todo lo que hicieron las cargas quedó en la auditoría a nombre de ADMIN, no como "DIRECTO" (hallado 11/12/2026:
  // la carga usaba la conexión sin decirle a SQL Server quién trabajaba). Esta prueba no toca la base a mano.
  const { desde } = leerEstado('campanas-ciclo-desde', { desde: '' });
  expect(desde).not.toBe('');
  const tablas = `('cuentas.Cuenta', 'cuentas.Telefono', 'cargas.Carga', 'cargas.CargaCuenta')`;
  expect(uno(`SELECT COUNT(*) FROM auditoria.Movimiento WHERE Origen = 'DIRECTO' AND Entidad IN ${tablas} AND FechaRegistro >= '${desde}'`)).toBe('0');
  expect(Number(uno(`SELECT COUNT(*) FROM auditoria.Movimiento WHERE Origen = 'BASE' AND Usuario = 'ADMIN' AND Entidad = 'cuentas.Cuenta'
    AND FechaRegistro >= '${desde}'`))).toBeGreaterThan(0);
});
