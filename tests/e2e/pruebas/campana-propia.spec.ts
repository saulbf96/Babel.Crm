import { test, expect, type Locator, type Page } from './base';
import {
  abrirCuenta, admin, asegurarCampanaPrueba, avisoError, CAMPANA_PRUEBA, cerrarAvisos, cerrarSesion, comentarioPrueba, elegirEnLista,
  elegirPrimera, elegirTelefono, entrarComo, guardarSinContacto, historial, intentarEntrar, ventana, captura,
} from './ayudantes';
import { guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

// GUARDA: un ambiente COMPLETO y propio, de cero a fin, sin tocar nada real:
//   campaña "ZZ PLAYWRIGHT…" → layout v1 y v2 → carga de cuentas (y recarga) → perfil propio →
//   empleado en esa campaña → el empleado entra y gestiona una cuenta cargada → desactivar campaña.
// La limpieza borra la campaña con TODO lo suyo (cuentas, cargas, layout, gestiones), el empleado y el perfil.
test.describe.configure({ mode: 'default' });

// El sello se guarda: si una prueba falla y el archivo vuelve a arrancar, sigue usando la MISMA campaña de prueba.
const { sello: SELLO } = leerEstado('campana-propia-sello', { sello: String(Date.now()).slice(-6) });
guardarEstado('campana-propia-sello', { sello: SELLO });
const NOMBRE_INICIAL = `ZZ PLAYWRIGHT CAMPANA ${SELLO}`;
const CAMPANA = `ZZ PLAYWRIGHT CAMPANA ${SELLO} EDITADA`;
const PERFIL = `PRUEBA PLAYWRIGHT SUPERVISOR ${SELLO}`;
const PERFIL_BORRAR = `PRUEBA PLAYWRIGHT BORRAR ${SELLO}`;
const BUSCAR_EMPLEADO = 'PLAYWRIGHT CAMPANA';
const CUENTAS = ['1-88-8888-000001', '1-88-8888-000002', '1-88-8888-000003'];
let { usuario, contrasena } = leerEstado('campana-propia', { usuario: '', contrasena: '' });

test.beforeAll(() => limpiarUnaVez('campana-propia'));

// ---------------------------------------------------------------- ayudas de este archivo
async function entrarAdmin(page: Page, campana?: string): Promise<void> {
  await entrarComo(page, admin());
  if (campana) await asegurarCampanaPrueba(page, campana);
}

async function irACampanas(page: Page): Promise<void> {
  await entrarAdmin(page);
  await page.goto('/administracion/campanas');
  await expect(page.getByRole('heading', { name: 'Campañas', level: 1 })).toBeVisible();
  await page.locator('mat-button-toggle', { hasText: 'Todas' }).click();
}

const filaCampana = (page: Page, nombre: string) =>
  page.getByRole('row').filter({ has: page.getByRole('cell', { name: nombre, exact: true }) });

/** Archivo CSV en memoria (no hace falta tenerlo en disco). */
function csv(nombre: string, filas: string[][]) {
  return { name: nombre, mimeType: 'text/csv', buffer: Buffer.from(filas.map((f) => f.join(',')).join('\r\n'), 'utf-8') };
}

/** En la ventana de Layout llena la fila i: columna, destino y (si se da) tipo. */
async function columnaLayout(dlg: Locator, i: number, columna: string, destino: string, tipo?: string): Promise<void> {
  await dlg.getByRole('textbox', { name: 'Columna en el archivo' }).nth(i).fill(columna);
  await dlg.getByRole('combobox', { name: 'A dónde va' }).nth(i).selectOption(destino);
  if (tipo) await dlg.getByRole('combobox', { name: 'Tipo de dato' }).nth(i).selectOption(tipo);
}

async function cargarArchivo(page: Page, archivo: ReturnType<typeof csv>): Promise<Locator> {
  await entrarAdmin(page);
  await page.goto('/administracion/carga-asignaciones');
  await elegirEnLista(page, 'Campaña', CAMPANA);
  await page.locator('input[type="file"]').first().setInputFiles(archivo);
  await page.getByRole('button', { name: /Revisar archivo/ }).click();
  const previa = page.locator('section.tarjeta').filter({ has: page.getByRole('heading', { name: 'Revisa antes de confirmar' }) });
  await expect(previa).toBeVisible({ timeout: 60_000 });
  return previa;
}

async function confirmarCarga(page: Page, previa: Locator): Promise<void> {
  const masiva = previa.getByRole('checkbox', { name: /Sí, es el archivo correcto/ });
  if (await masiva.isVisible()) await masiva.check();
  await previa.getByRole('button', { name: /Confirmar carga/ }).click();
  await expect(page.getByRole('heading', { name: 'Carga aplicada' })).toBeVisible({ timeout: 60_000 });
}

async function permiso(page: Page, grupo: string, titulo: string): Promise<void> {
  // getByLabel también halla su menú abierto; por eso combobox. La opción se busca en el menú de ESTA lista
  // (el de la lista anterior puede seguir cerrándose) y se espera a que el menú se cierre antes de seguir.
  const lista = page.getByRole('combobox', { name: grupo, exact: true });
  await lista.click();
  const menu = page.getByRole('listbox', { name: grupo, exact: true });
  const opcion = menu.getByRole('option', { name: titulo, exact: true });
  const antes = await opcion.getAttribute('aria-selected');
  // Con el menú todavía abriéndose el clic a veces no cuenta: se revisa que la opción sí cambió y, si no, se repite.
  await expect(async () => {
    if ((await opcion.getAttribute('aria-selected')) === antes) await opcion.click();
    await expect(opcion).not.toHaveAttribute('aria-selected', antes ?? '', { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

async function abrirPerfiles(page: Page): Promise<Locator> {
  await entrarAdmin(page);
  await page.goto('/administracion/configuracion');
  await page.getByRole('tab', { name: 'Perfiles' }).click();
  return page.getByRole('tabpanel', { name: 'Perfiles' });
}

async function crearPerfil(page: Page, panel: Locator, nombre: string, permisos: [string, string][]): Promise<void> {
  await panel.getByRole('button', { name: /Nuevo perfil/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del perfil' }).fill(nombre);
  for (const [grupo, titulo] of permisos) await permiso(page, grupo, titulo);
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await expect(panel.getByRole('row').filter({ hasText: nombre.toUpperCase() })).toHaveCount(1);
}

const filaPerfil = (panel: Locator, nombre: string) => panel.getByRole('row').filter({ hasText: nombre.toUpperCase() });

// ================================================================ CAMPAÑA
test('1. crear campaña: sin nombre y con nombre repetido no deja; con nombre nuevo sí', async ({ page }) => {
  await irACampanas(page);
  const dlg = ventana(page, 'Nueva campaña');

  await page.getByRole('button', { name: /Nueva campaña/ }).click();
  await dlg.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(dlg).toBeVisible(); // sin nombre no se crea

  await dlg.getByLabel('Nombre de la campaña').fill(CAMPANA_PRUEBA);
  await dlg.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(dlg.getByText('Ya existe una campaña con ese nombre.')).toBeVisible();

  await dlg.getByLabel('Nombre de la campaña').fill(NOMBRE_INICIAL.toLowerCase()); // se guarda en mayúsculas
  await dlg.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(page.getByText(`Campaña ${NOMBRE_INICIAL} creada.`, { exact: false })).toBeVisible();
  // Al crearla abre sola la ventana del layout ("Ahora arma su layout de carga"): se cierra sin guardar
  const layout = ventana(page, `Layout de ${NOMBRE_INICIAL}`);
  await expect(layout).toBeVisible();
  await layout.getByRole('button', { name: 'Cancelar' }).click();
  await expect(layout).toHaveCount(0);
  await cerrarAvisos(page);
  await expect(filaCampana(page, NOMBRE_INICIAL)).toContainText('Sin layout');
});

test('2. editar campaña: cambiarle el nombre', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, NOMBRE_INICIAL).getByRole('button', { name: /Editar/ }).click();
  const dlg = ventana(page, 'Editar campaña');
  await dlg.getByLabel('Nombre de la campaña').fill(CAMPANA);
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(`Campaña ${CAMPANA} actualizada.`)).toBeVisible();
  await cerrarAvisos(page);
  await expect(filaCampana(page, CAMPANA)).toBeVisible();
  await expect(filaCampana(page, NOMBRE_INICIAL)).toHaveCount(0);
});

// ================================================================ LAYOUT
test('3. layout: las reglas no dejan guardar uno mal hecho', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA}`);
  const guardar = dlg.getByRole('button', { name: /Guardar (layout|versión)/ });

  // Columna sin nombre
  await dlg.getByRole('button', { name: /Agregar columna/ }).click();
  await expect(dlg.getByText('Hay columnas sin nombre.')).toBeVisible();
  await expect(guardar).toBeDisabled();

  // Dos columnas como número de cuenta
  await columnaLayout(dlg, 0, 'CUENTA', 'LLAVE');
  await dlg.getByRole('button', { name: /Agregar columna/ }).click();
  await columnaLayout(dlg, 1, 'OTRA_CUENTA', 'LLAVE');
  await expect(dlg.getByText('Marca una sola columna como número de cuenta.')).toBeVisible();
  await expect(guardar).toBeDisabled();

  // Columna repetida
  await columnaLayout(dlg, 1, 'cuenta', 'ADICIONAL');
  await expect(dlg.getByText(/Columnas repetidas/)).toBeVisible();
  await expect(guardar).toBeDisabled();

  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(filaCampana(page, CAMPANA)).toContainText('Sin layout'); // no se guardó nada
});

test('4. layout versión 1: cuenta, nombre, saldo y teléfono', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA}`);
  const columnas: [string, string, string?][] = [
    ['CUENTA', 'LLAVE'],
    ['NOMBRE', 'NOMBRE'],
    ['SALDO', 'SALDO', 'DECIMAL'],
    ['TELEFONO', 'TELEFONO'],
  ];
  for (let i = 0; i < columnas.length; i++) {
    await dlg.getByRole('button', { name: /Agregar columna/ }).click();
    await columnaLayout(dlg, i, ...(columnas[i] as [string, string, string?]));
  }
  await expect(dlg.getByText('4 columnas')).toBeVisible();
  await dlg.getByRole('button', { name: /Guardar layout/ }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 2000);
  await irACampanas(page); // se vuelve a leer (y la pantalla queda limpia tras cerrar la ventana)
  await expect(filaCampana(page, CAMPANA)).toContainText('v1');
  await expect(filaCampana(page, CAMPANA)).toContainText('4 columnas');
});

test('5. layout versión 2: agrega CIUDAD, la mueve y quita una que sobra', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA}`);
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' })).toHaveCount(4);

  await dlg.getByRole('button', { name: /Agregar columna/ }).click();
  await columnaLayout(dlg, 4, 'SOBRA', 'ADICIONAL');
  await dlg.getByRole('button', { name: /Agregar columna/ }).click();
  await columnaLayout(dlg, 5, 'CIUDAD', 'ADICIONAL');
  await dlg.getByRole('button', { name: 'Subir', exact: true }).nth(5).click(); // CIUDAD sube antes de SOBRA
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' }).nth(4)).toHaveValue('CIUDAD');
  await dlg.getByRole('button', { name: 'Quitar', exact: true }).nth(5).click(); // quita SOBRA
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' })).toHaveCount(5);

  await dlg.getByRole('button', { name: /Guardar versión 2/ }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 2000);
  await irACampanas(page); // se vuelve a leer (y la pantalla queda limpia tras cerrar la ventana)
  await expect(filaCampana(page, CAMPANA)).toContainText('v2');
  await expect(filaCampana(page, CAMPANA)).toContainText('5 columnas');
});

// ================================================================ CARGA DE CUENTAS
test('6. carga de cuentas: revisa el archivo, muestra cuántas y la aplica', async ({ page }) => {
  const previa = await cargarArchivo(
    page,
    csv('zz-playwright-1.csv', [
      ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'CIUDAD'],
      [CUENTAS[0], 'CLIENTE PRUEBA UNO', '1500.50', '5588880001', 'MONTERREY'],
      [CUENTAS[1], 'CLIENTE PRUEBA DOS', '2500.00', '5588880002', 'PUEBLA'],
      [CUENTAS[2], 'CLIENTE PRUEBA TRES', '3500.75', '5588880003', 'LEON'],
    ]),
  );
  await expect(previa).toContainText(CAMPANA);
  await expect(previa).toContainText('layout v2');
  await expect(previa.locator('.cambio')).toContainText('3');
  await confirmarCarga(page, previa);

  await irACampanas(page);
  await expect(filaCampana(page, CAMPANA).getByRole('cell').nth(4)).toHaveText('3'); // columna Cuentas
});

test('7. recarga: una fila sin cuenta y una repetida se avisan; cancelar no cambia nada; confirmar sí', async ({ page }) => {
  const archivo = csv('zz-playwright-2.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'CIUDAD'],
    [CUENTAS[0], 'CLIENTE PRUEBA UNO', '1200.00', '5588880001', 'MONTERREY'],
    [CUENTAS[1], 'CLIENTE PRUEBA DOS', '2500.00', '5588880002', 'PUEBLA'],
    [CUENTAS[1], 'CLIENTE PRUEBA DOS', '2400.00', '5588880002', 'PUEBLA'],
    [CUENTAS[2], 'CLIENTE PRUEBA TRES', '3500.75', '5588880003', 'LEON'],
    ['', 'SIN CUENTA', '10.00', '5588880009', 'X'],
  ]);
  let previa = await cargarArchivo(page, archivo);
  await expect(previa).toContainText(/sin número de cuenta/);
  await expect(previa).toContainText(/repetidas/);
  await previa.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page.getByText('Carga cancelada. No se cambió ninguna cuenta.')).toBeVisible();
  await cerrarAvisos(page);

  previa = await cargarArchivo(page, archivo);
  await confirmarCarga(page, previa);
});

// ================================================================ PERFILES
test('8. perfiles: crear, editar (descripción y permisos), desactivar y eliminar', async ({ page }) => {
  let panel = await abrirPerfiles(page);
  await crearPerfil(page, panel, PERFIL_BORRAR, [['Gestión', 'Gestión']]);
  const permisosAntes = Number(await filaPerfil(panel, PERFIL_BORRAR).getByRole('cell').nth(3).innerText());

  await filaPerfil(panel, PERFIL_BORRAR).getByRole('button', { name: /Editar/ }).click();
  await panel.getByRole('textbox', { name: 'Descripción' }).fill('Perfil temporal de prueba editado');
  await permiso(page, 'Herramientas', 'Calculadora');
  await panel.getByRole('checkbox', { name: 'Activo' }).uncheck();
  await panel.getByRole('button', { name: /Guardar/ }).click();
  // Se espera la confirmación: así, si el servidor rechaza los permisos, la prueba dice el porqué.
  await expect(page.getByText(`Perfil "${PERFIL_BORRAR}" actualizado.`)).toBeVisible();

  panel = await abrirPerfiles(page); // se vuelve a leer de la base
  const fila = filaPerfil(panel, PERFIL_BORRAR);
  await expect(fila).toContainText('Perfil temporal de prueba editado');
  await expect(fila).toContainText('Inactivo');
  await expect(fila.getByRole('cell').nth(3)).toHaveText(String(permisosAntes + 1));

  await fila.getByRole('button', { name: /^Eliminar / }).click();
  await fila.getByRole('button', { name: 'No', exact: true }).click(); // primero se arrepiente
  await expect(fila).toHaveCount(1);
  await fila.getByRole('button', { name: /^Eliminar / }).click();
  await fila.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(filaPerfil(panel, PERFIL_BORRAR)).toHaveCount(0);
});

test('9. perfil Supervisor de prueba: Gestión + Promesas y negociaciones', async ({ page }) => {
  const panel = await abrirPerfiles(page);
  await crearPerfil(page, panel, PERFIL, [
    ['Gestión', 'Gestión'],
    ['Herramientas', 'Calculadora'],
    ['Herramientas', 'Notas'],
    ['Administración', 'Promesas y negociaciones'],
  ]);
});

// ================================================================ EMPLEADO EN LA CAMPAÑA NUEVA
test('10. alta de un empleado en la campaña nueva con el perfil nuevo', async ({ page }) => {
  await entrarAdmin(page);
  await page.goto('/administracion/alta-empleados');
  await page.getByLabel('Campañas', { exact: true }).click();
  await page.getByRole('option', { name: CAMPANA, exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Nombre', { exact: true }).fill('PLAYWRIGHT');
  await page.getByLabel('Apellido paterno', { exact: true }).fill('CAMPANA');
  await page.getByLabel('Apellido materno', { exact: true }).fill('PRUEBA');
  await elegirPrimera(page, 'Puesto');
  await elegirEnLista(page, 'Perfil de acceso', PERFIL.toUpperCase());
  await elegirPrimera(page, 'Sexo');
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  const homonimo = page.getByRole('button', { name: /Es otra persona con el mismo nombre/ });
  if (await homonimo.isVisible({ timeout: 3000 }).catch(() => false)) await homonimo.click();

  const dlg = ventana(page, 'Empleado dado de alta');
  const codigos = dlg.locator('code');
  await expect(codigos).toHaveCount(2);
  usuario = (await codigos.nth(0).innerText()).trim();
  contrasena = (await codigos.nth(1).innerText()).trim();
  guardarEstado('campana-propia', { usuario, contrasena });
  await dlg.getByRole('button', { name: 'Entendido' }).click();
});

test('11. un perfil que alguien usa no se puede eliminar', async ({ page }) => {
  const panel = await abrirPerfiles(page);
  await expect(filaPerfil(panel, PERFIL).getByRole('cell').nth(2)).toHaveText('1'); // Personas
  await expect(filaPerfil(panel, PERFIL).getByRole('button', { name: /^Eliminar / })).toBeDisabled();
});

test('12. el empleado entra (cambia contraseña), está en la campaña nueva y gestiona una cuenta cargada', async ({ page }) => {
  await intentarEntrar(page, usuario, contrasena);
  await expect(page).toHaveURL(/cambiar-contrasena/);
  contrasena = `Pw!${Date.now()}b`;
  guardarEstado('campana-propia', { usuario, contrasena });
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(contrasena);
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page).not.toHaveURL(/cambiar-contrasena|acceso/);
  await cerrarAvisos(page, 1500);

  await page.goto('/gestion/nueva');
  await expect(page.getByText(CAMPANA).first()).toBeVisible();

  await abrirCuenta(page, CUENTAS[0]);
  const datos = page.getByRole('region', { name: 'Datos de la cuenta' });
  await expect(datos).toContainText('CLIENTE PRUEBA UNO');
  await expect(datos).toContainText(/1,?200/); // el saldo de la SEGUNDA carga
  const comentario = comentarioPrueba('cuenta de la campaña nueva');
  await guardarSinContacto(page, comentario);
  await expect(historial(page)).toContainText(comentario);
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();

  // Una cuenta de OTRA campaña no aparece
  await page.getByPlaceholder('Buscar por cuenta, nombre o teléfono').fill('1-99-9999-999999');
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toHaveCount(0, { timeout: 5000 });
});

test('13. con su perfil entra a Promesas y negociaciones, pero no a Campañas ni Usuarios', async ({ page }) => {
  await intentarEntrar(page, usuario, contrasena);
  await cerrarAvisos(page, 1500);
  await page.goto('/administracion/promesas');
  await expect(page.getByRole('heading', { name: 'Promesas y negociaciones', level: 1 })).toBeVisible();
  // Pegar la dirección de algo que no le toca le CIERRA la sesión y va al login con aviso (10/12/2026)
  for (const [ruta, titulo] of [['/administracion/campanas', 'Campañas'], ['/administracion/usuarios', 'Usuarios']] as const) {
    if (/\/acceso/.test(page.url())) {
      await intentarEntrar(page, usuario, contrasena);
      await cerrarAvisos(page, 1500);
    }
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/acceso\?expiro=1/);
    await expect(page.getByText('Tu sesión expiró. Vuelve a iniciar sesión.')).toBeVisible();
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toHaveCount(0);
  }
});

// ================================================================ CONFIGURACIÓN DE LA CAMPAÑA NUEVA (cada pestaña)
// Todo se hace en la campaña ZZ PLAYWRIGHT: la configuración real no se toca.
/** Guardados (POST/PUT/DELETE a /api) que siguen en camino, por página. */
const enCamino = new WeakMap<Page, Set<object>>();
function vigilarGuardados(page: Page): Set<object> {
  let pendientes = enCamino.get(page);
  if (!pendientes) {
    const p = new Set<object>();
    const esGuardado = (r: { method(): string; url(): string }) => r.method() !== 'GET' && r.url().includes('/api/');
    page.on('request', (r) => { if (esGuardado(r)) p.add(r); });
    page.on('requestfinished', (r) => p.delete(r));
    page.on('requestfailed', (r) => p.delete(r));
    enCamino.set(page, p);
    pendientes = p;
  }
  return pendientes;
}

async function configuracion(page: Page, pestana: string): Promise<Locator> {
  // Antes de salir, que termine lo que se estaba guardando: si no, el navegador corta la petición y el
  // servidor cancela el guardado (en local era tan rápido que no se notaba; en el servidor sí).
  const pendientes = vigilarGuardados(page);
  await expect.poll(() => pendientes.size, { timeout: 15_000 }).toBe(0);
  await entrarAdmin(page, CAMPANA);
  await page.goto('/administracion/configuracion');
  await expect(page.getByText(`Estás configurando ${CAMPANA}`)).toBeVisible();
  await page.getByRole('tab', { name: pestana, exact: true }).click();
  return page.getByRole('tabpanel', { name: pestana });
}

/**
 * "Usa la lista general" → "Crear lista propia" → "Lista de <campaña>".
 * 12/12/2026 (decisión del usuario): la lista propia es PROPIA: nace VACÍA, no se marca ni se copia nada de la general.
 */
async function crearListaPropia(panel: Locator): Promise<void> {
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
  // "No" no crea nada
  await panel.getByRole('button', { name: 'Crear lista propia' }).click();
  await expect(panel.getByText(/Empieza vacía y agregas lo que use/)).toBeVisible();
  await expect(panel.locator('mat-checkbox')).toHaveCount(0); // ya no hay casillas de la general
  await panel.getByRole('button', { name: 'No', exact: true }).click();
  await expect(panel.getByText('Usa la lista general')).toBeVisible();

  await panel.getByRole('button', { name: 'Crear lista propia' }).click();
  await panel.getByRole('button', { name: 'Sí, crear' }).click();
  await expect(panel.getByText(`Lista de ${CAMPANA}`, { exact: true })).toBeVisible(); // exacto: la nota "La lista de…" también lo contiene
  // Vacía: ninguna fila de la general y el aviso de que hay que agregar
  await expect(panel.getByRole('status').filter({ hasText: 'está vacía' })).toBeVisible();
  await expect(panel.locator('tbody tr')).toHaveCount(0);
}

async function volverAListaGeneral(panel: Locator): Promise<void> {
  await panel.getByRole('button', { name: 'Volver a la lista general' }).click();
  await panel.getByRole('button', { name: 'Sí, volver' }).click();
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
}

/** HH:MM de dentro de N minutos (negativo = hace N minutos). */
function horaEn(minutos: number): string {
  const d = new Date(Date.now() + minutos * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const RECESO = `PRUEBA PLAYWRIGHT RECESO ${SELLO}`;

for (const [pestana, titulo] of [
  ['Lugares de pago', 'Lugar de pago'],
  ['Razones de mora', 'Razón de mora'],
  ['Fuentes de ingreso', 'Fuente de ingreso'],
] as const) {
  test(`config ${pestana}: lista propia → agregar → editar y desactivar → eliminar → volver a la general`, async ({ page }) => {
    const panel = await configuracion(page, pestana);
    await crearListaPropia(panel);

    const nombre = `PRUEBA PLAYWRIGHT ${SELLO}`;
    await panel.getByRole('button', { name: /Agregar/ }).click();
    await panel.getByRole('textbox', { name: titulo }).fill(nombre);
    await panel.getByRole('button', { name: /Guardar/ }).click();
    await expect(avisoError(page)).toBeHidden();
    const fila = panel.getByRole('row').filter({ hasText: nombre });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Activo');
    // La lista propia debe quedar con al menos una opción activa (regla 50268): se agrega otra que se queda.
    await panel.getByRole('button', { name: /Agregar/ }).click();
    await panel.getByRole('textbox', { name: titulo }).fill(`QUEDA PLAYWRIGHT ${SELLO}`);
    await panel.getByRole('button', { name: /Guardar/ }).click();
    await expect(panel.getByRole('row').filter({ hasText: `QUEDA PLAYWRIGHT ${SELLO}` })).toHaveCount(1);

    await fila.getByRole('button', { name: /Editar/ }).click();
    await panel.getByRole('textbox', { name: titulo }).fill(`${nombre} EDITADO`);
    await panel.getByRole('checkbox', { name: 'Activo' }).uncheck();
    await panel.getByRole('button', { name: /Guardar/ }).click();
    const editada = panel.getByRole('row').filter({ hasText: `${nombre} EDITADO` });
    await expect(editada).toContainText('Inactivo');

    await editada.getByRole('button', { name: /^Eliminar /i }).click();
    await editada.getByRole('button', { name: 'Sí, eliminar' }).click();
    await expect(panel.getByRole('row').filter({ hasText: nombre })).toHaveCount(0);

    await volverAListaGeneral(panel);
  });
}

test('config Tipificación: lista propia → agregar opción → editarla → reglas de promesa → quitarla → volver a la general', async ({ page }) => {
  let panel = await configuracion(page, 'Tipificación');
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
  await panel.getByRole('button', { name: 'Crear lista propia' }).click();
  await expect(panel.getByText(/Empieza vacía y la armas tú/)).toBeVisible();
  await panel.getByRole('button', { name: 'Sí, crear' }).click();
  await expect(panel.getByText('Lista propia', { exact: true })).toBeVisible();
  // 12/12/2026: nace VACÍA (no copia la general)
  await expect(panel.locator('table.resultados tbody tr')).toHaveCount(0);

  // Agregar: la que se edita y quita, y una con contacto y otra sin contacto que se quedan (el árbol pide de las dos)
  let dlg = ventana(page, 'Nueva opción');
  for (const [boton, nombre] of [['first', 'PRUEBA PLAYWRIGHT OPCION'], ['first', 'PRUEBA PLAYWRIGHT QUEDA SI'], ['last', 'PRUEBA PLAYWRIGHT QUEDA NO']] as const) {
    await panel.getByRole('button', { name: /Agregar opción/ })[boton]().click();
    await dlg.locator('input[name="nombre"]').fill(nombre);
    await dlg.getByRole('button', { name: 'Listo' }).click();
    await expect(panel.getByText(new RegExp(nombre, 'i'))).toBeVisible();
  }
  await expect(panel.locator('table.resultados tbody tr')).toHaveCount(3);
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  panel = await configuracion(page, 'Tipificación'); // se vuelve a leer de la base
  await expect(panel.getByText(/prueba playwright opcion/i)).toBeVisible();

  // Editar
  await panel.getByRole('button', { name: /^Editar prueba playwright opcion/i }).click();
  dlg = ventana(page, 'Editar opción');
  await dlg.locator('input[name="nombre"]').fill('PRUEBA PLAYWRIGHT OPCION DOS');
  await dlg.getByRole('button', { name: 'Listo' }).click();

  // Reglas de promesa de la campaña
  await panel.getByRole('spinbutton', { name: 'Días máximos' }).fill('20');
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  panel = await configuracion(page, 'Tipificación');
  await expect(panel.getByText(/prueba playwright opcion dos/i)).toBeVisible();
  await expect(panel.getByRole('spinbutton', { name: 'Días máximos' })).toHaveValue('20');

  // Quitar
  await panel.getByRole('button', { name: /^Quitar prueba playwright opcion dos/i }).click();
  await panel.getByRole('button', { name: 'Sí, quitar' }).click();
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  panel = await configuracion(page, 'Tipificación');
  await expect(panel.getByText(/prueba playwright opcion/i)).toHaveCount(0);

  await panel.getByRole('button', { name: 'Volver a la lista general' }).click();
  await panel.getByRole('button', { name: 'Sí, volver' }).click();
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
});

test('config Recesos (tipos): lista propia → crear dos → editar minutos → eliminar uno', async ({ page }) => {
  const panel = await configuracion(page, 'Recesos');
  await crearListaPropia(panel);

  for (const [nombre, minutos] of [[RECESO, '15'], [`PRUEBA PLAYWRIGHT BORRAR ${SELLO}`, '5']]) {
    await panel.getByRole('button', { name: /Nuevo receso/ }).click();
    await panel.getByRole('textbox', { name: 'Nombre del receso' }).fill(nombre);
    await panel.getByRole('spinbutton', { name: 'Minutos permitidos' }).fill(minutos);
    await panel.getByRole('button', { name: /Guardar/ }).click();
    await expect(avisoError(page)).toBeHidden();
    await expect(panel.getByRole('row').filter({ hasText: nombre })).toHaveCount(1);
  }

  // Nombre repetido (10/12/2026): ni igual, ni en minúsculas con espacios, ni renombrando otro
  // La pantalla lo detecta antes de mandarlo ("Ya existe "…". Si quieres cambiarle algo, edita el que ya está en la lista.");
  // si llegara al servidor, este también lo rechaza ("Ya existe un receso con ese nombre.").
  const repetido = page.getByText(/Ya existe/).first();
  await panel.getByRole('button', { name: /Nuevo receso/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del receso' }).fill(`  ${RECESO.toLowerCase()}  `);
  await panel.getByRole('spinbutton', { name: 'Minutos permitidos' }).fill('10');
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(repetido).toBeVisible();
  await cerrarAvisos(page);
  await panel.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel.getByRole('row').filter({ hasText: RECESO })).toHaveCount(1);

  const borrar = panel.getByRole('row').filter({ hasText: `PRUEBA PLAYWRIGHT BORRAR ${SELLO}` });
  await borrar.getByRole('button', { name: /Editar/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del receso' }).fill(RECESO);
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(repetido).toBeVisible();
  await cerrarAvisos(page);
  await panel.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel.getByRole('row').filter({ hasText: RECESO })).toHaveCount(1);

  await borrar.getByRole('button', { name: /Editar/ }).click();
  await panel.getByRole('spinbutton', { name: 'Minutos permitidos' }).fill('20');
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(borrar).toContainText('20');

  await borrar.getByRole('button', { name: /^Eliminar /i }).click();
  await borrar.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(borrar).toHaveCount(0);
});

test('receso normal: el empleado toma el receso de su campaña y regresa a trabajar', async ({ browser }) => {
  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(empleado, usuario, contrasena);
  await cerrarAvisos(empleado, 1500);
  await empleado.goto('/gestion/nueva');
  await empleado.getByRole('button', { name: /Receso/ }).click();
  await empleado.getByRole('menuitem').filter({ hasText: new RegExp(RECESO, 'i') }).click();
  await empleado.getByRole('button', { name: 'Sí, iniciar receso' }).click();
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeVisible();
  await empleado.getByRole('button', { name: /Regresar a trabajar/ }).click();
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeHidden();
  await empleado.close();
});

test('receso programado: le cae al perfil elegido, no deja regresar antes, el admin lo termina, se edita y se elimina', async ({ page, browser }) => {
  test.skip(new Date().getHours() >= 23, 'Cerca de medianoche el horario cruzaría de día');
  const panel = await configuracion(page, 'Recesos');
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  await panel.getByRole('button', { name: /Programar receso/ }).click();

  const editor = panel.locator('.panel-perfil').last();
  await editor.getByRole('textbox', { name: 'Nombre del receso' }).fill(RECESO); // su propio nombre (12/12/2026)
  await editor.locator('input[type="time"]').nth(0).fill(horaEn(-1)); // ya empezó
  await editor.locator('input[type="time"]').nth(1).fill(horaEn(30));
  await editor.locator('select').nth(0).selectOption('fecha'); // solo hoy
  await editor.getByRole('checkbox', { name: new RegExp(PERFIL, 'i') }).check(); // solo al perfil de prueba
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  const fila = panel.getByRole('row').filter({ hasText: new RegExp(RECESO, 'i') });
  await expect(fila).toHaveCount(1);

  // Al empleado le cae solo y NO puede regresar antes
  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(empleado, usuario, contrasena);
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeVisible({ timeout: 60_000 });
  await expect(empleado.getByRole('button', { name: /Regresar a trabajar/ })).toHaveCount(0);

  // El administrador lo termina antes: el empleado vuelve a trabajar solo
  await fila.getByRole('button', { name: 'Terminar ahora' }).click();
  await fila.getByRole('button', { name: 'Sí, terminar' }).click();
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeHidden({ timeout: 60_000 });
  await empleado.close();

  // Editar (desactivarlo) y eliminar
  await fila.getByRole('button', { name: /Editar/ }).click();
  await editor.getByRole('checkbox', { name: 'Activo' }).uncheck();
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await fila.getByRole('button', { name: 'Eliminar receso programado' }).click();
  await fila.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(fila).toHaveCount(0);
});

test('config Sesión: cambia los minutos de inactividad y se quedan guardados', async ({ page }) => {
  let panel = await configuracion(page, 'Sesión');
  const lista = () => panel.getByRole('combobox', { name: 'Minutos sin actividad' });
  const antes = (await lista().locator('option:checked').innerText()).trim();
  const opciones = (await lista().locator('option').allInnerTexts()).map((t) => t.trim());
  const nueva = opciones.find((o) => o !== antes)!;
  await lista().selectOption({ label: nueva });
  await panel.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(avisoError(page)).toBeHidden();
  panel = await configuracion(page, 'Sesión');
  await expect(lista().locator('option:checked')).toHaveText(nueva);
});

test('config Puestos: crear → editar y desactivar → eliminar', async ({ page }) => {
  const panel = await configuracion(page, 'Puestos');
  const nombre = `PRUEBA PLAYWRIGHT PUESTO ${SELLO}`;
  await panel.getByRole('button', { name: /Nuevo puesto/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del puesto' }).fill(nombre);
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await expect(panel.getByRole('row').filter({ hasText: nombre })).toHaveCount(1);

  await panel.getByRole('row').filter({ hasText: nombre }).getByRole('button', { name: /Editar/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del puesto' }).fill(`${nombre} DOS`);
  await panel.getByRole('checkbox', { name: 'Activo' }).uncheck();
  await panel.getByRole('button', { name: /Guardar/ }).click();
  const editado = panel.getByRole('row').filter({ hasText: `${nombre} DOS` });
  await expect(editado).toContainText('Inactivo');

  await editado.getByRole('button', { name: /^Eliminar /i }).click();
  await editado.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(panel.getByRole('row').filter({ hasText: nombre })).toHaveCount(0);
});

// ================================================================ MÁS DE CAMPAÑAS, CARGA Y CONFIGURACIÓN (09/12/2026)
test('layout: ver una versión anterior, "Volver a la vigente" y "Usar como base"', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA}`);
  const versiones = dlg.locator('label.versiones select');
  await versiones.selectOption('1');
  await expect(dlg.getByText(/Estás viendo la versión v1/)).toBeVisible();
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' })).toHaveCount(4); // v1 tenía 4
  await dlg.getByRole('button', { name: 'Volver a la vigente' }).click();
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' })).toHaveCount(5);
  await versiones.selectOption('1');
  await dlg.getByRole('button', { name: 'Usar como base' }).click();
  await expect(dlg.getByText(/Estás viendo la versión/)).toHaveCount(0); // ya se puede editar
  await expect(dlg.getByRole('textbox', { name: 'Columna en el archivo' })).toHaveCount(4);
  await dlg.getByRole('button', { name: 'Cancelar' }).click(); // no se guarda: sigue la v2
  await irACampanas(page);
  await expect(filaCampana(page, CAMPANA)).toContainText('v2');
});

test('layout: "Leer desde archivo" detecta columnas nuevas y "Quitar las que no vienen"; visible para el gestor', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA}`);
  await dlg.locator('input[type="file"]').setInputFiles(csv('zz-layout.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'COLOR'],
    ['1', 'A', '1.00', '5500000000', 'AZUL'],
  ]));
  await expect(dlg.getByText(/Se leyó/)).toBeVisible();
  await expect(dlg.locator('.marca.nueva')).toHaveCount(1); // COLOR
  await expect(dlg.locator('.marca.no-viene')).toHaveCount(1); // CIUDAD
  await dlg.getByRole('button', { name: 'Quitar las que no vienen' }).click();
  await expect(dlg.locator('.marca.no-viene')).toHaveCount(0);
  // Todas visibles para el gestor, y guardar como v3 con CIUDAD de regreso (para que la carga siga igual)
  // Se cuenta ANTES y se espera el renglón nuevo: si se cuenta justo después del clic, todavía no aparece y se
  // escribiría encima de COLOR.
  const columnas = dlg.getByRole('textbox', { name: 'Columna en el archivo' });
  const n = await columnas.count();
  await dlg.getByRole('button', { name: /Agregar columna/ }).click();
  await expect(columnas).toHaveCount(n + 1);
  await columnaLayout(dlg, n, 'CIUDAD', 'ADICIONAL');
  const todas = dlg.getByRole('checkbox', { name: 'Marcar o desmarcar todas para el gestor' });
  if (!(await todas.isChecked())) await todas.check();
  await dlg.getByRole('button', { name: /Guardar versión 3/ }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 2000);
  await irACampanas(page);
  await expect(filaCampana(page, CAMPANA)).toContainText('v3');
});

test('carga: un archivo que no es .xlsx ni .csv se rechaza; "Quitar archivo" lo quita', async ({ page }) => {
  await entrarAdmin(page);
  await page.goto('/administracion/carga-asignaciones');
  await elegirEnLista(page, 'Campaña', CAMPANA);
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'malo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(page.getByText(/Archivo no válido|no es válido|\.xlsx o \.csv/).first()).toBeVisible();
  await cerrarAvisos(page);
  await page.locator('input[type="file"]').first().setInputFiles(csv('zz-quitar.csv', [['CUENTA'], ['1']]));
  await expect(page.getByText('zz-quitar.csv')).toBeVisible();
  await page.getByRole('button', { name: 'Quitar archivo' }).click();
  await expect(page.getByText('Ningún archivo seleccionado (.xlsx o .csv)')).toBeVisible();
});

test('carga: avisos de datos mal escritos se descargan en Excel; si se sale sin confirmar, al volver la retoma', async ({ page }) => {
  const previa = await cargarArchivo(page, csv('zz-playwright-3.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'COLOR', 'CIUDAD'],
    [CUENTAS[0], 'CLIENTE PRUEBA UNO', 'NO ES NUMERO', '5588880001', 'AZUL', 'MONTERREY'],
    [CUENTAS[1], 'CLIENTE PRUEBA DOS', '2500.00', '5588880002', 'ROJO', 'PUEBLA'],
    [CUENTAS[2], 'CLIENTE PRUEBA TRES', '3500.75', '5588880003', 'VERDE', 'LEON'],
  ]));
  await expect(previa).toContainText(/dato mal escrito/);
  const [d] = await Promise.all([page.waitForEvent('download'), previa.getByRole('button', { name: /Ver en Excel/ }).click()]);
  expect(d.suggestedFilename()).toMatch(/\.xlsx$/);

  // Se va sin confirmar y regresa: la pantalla la retoma donde se quedó
  await page.goto('/administracion/empleados');
  await page.goto('/administracion/carga-asignaciones');
  await elegirEnLista(page, 'Campaña', CAMPANA);
  const otraVez = page.locator('section.tarjeta').filter({ has: page.getByRole('heading', { name: 'Revisa antes de confirmar' }) });
  await expect(otraVez).toBeVisible({ timeout: 30_000 });
  await confirmarCarga(page, otraVez);
});

test('carga: si faltan muchas cuentas en el archivo pide confirmar que es el correcto, y las que no vienen se desactivan', async ({ page }) => {
  const previa = await cargarArchivo(page, csv('zz-playwright-4.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'COLOR', 'CIUDAD'],
    [CUENTAS[0], 'CLIENTE PRUEBA UNO', '1200.00', '5588880001', 'AZUL', 'MONTERREY'],
  ]));
  // Salen 2 de 3 (67 %): pide la casilla "Sí, es el archivo correcto"
  await expect(previa).toContainText(/Faltan en el archivo/);
  await expect(previa).toContainText(/%/);
  await expect(previa.getByRole('button', { name: /Confirmar carga/ })).toBeDisabled();
  await confirmarCarga(page, previa);
  await irACampanas(page);
  await expect(filaCampana(page, CAMPANA).getByRole('cell').nth(4)).toHaveText('1'); // solo queda 1 activa

  // Se regresan las 3 para lo que sigue
  const otra = await cargarArchivo(page, csv('zz-playwright-5.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'TELEFONO', 'COLOR', 'CIUDAD'],
    [CUENTAS[0], 'CLIENTE PRUEBA UNO', '1200.00', '5588880001', 'AZUL', 'MONTERREY'],
    [CUENTAS[1], 'CLIENTE PRUEBA DOS', '2500.00', '5588880002', 'ROJO', 'PUEBLA'],
    [CUENTAS[2], 'CLIENTE PRUEBA TRES', '3500.75', '5588880003', 'VERDE', 'LEON'],
  ]));
  await confirmarCarga(page, otra);
});

test('carga: historial con filtros por estatus y "Quitar filtros"', async ({ page }) => {
  await entrarAdmin(page);
  await page.goto('/administracion/carga-asignaciones');
  await elegirEnLista(page, 'Campaña', CAMPANA);
  const conteo = page.locator('.conteo-historial');
  // Se espera a que el historial termine de cargar (al principio dice "0 de 0 cargas").
  await expect(page.getByRole('row').filter({ hasText: 'zz-playwright' }).first()).toBeVisible();
  await expect(conteo).not.toHaveText(/^0 de 0/);
  const total = (await conteo.innerText()).trim();
  await elegirEnLista(page, 'Estatus', 'Canceladas');
  await expect(page.getByRole('row').filter({ hasText: 'zz-playwright-2.csv' }).first()).toBeVisible(); // la que se canceló
  await expect(conteo).not.toHaveText(total);
  await page.getByRole('button', { name: /Quitar filtros/ }).click();
  await expect(conteo).toHaveText(total);
});

test('el gestor ve en "Datos de la campaña" lo que trae la carga (CIUDAD y COLOR)', async ({ page }) => {
  await intentarEntrar(page, usuario, contrasena);
  await cerrarAvisos(page, 1500);
  await page.goto('/gestion/nueva');
  await abrirCuenta(page, CUENTAS[0]);
  const datosCampana = page.getByLabel('Datos de la campaña');
  await expect(datosCampana.first()).toContainText(/MONTERREY/i);
  await expect(datosCampana.first()).toContainText(/AZUL/i);
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();
  await cerrarSesion(page);
});

test('config Tipificación: preguntas de una opción (agregar, subir, quitar), vista previa y "Descartar"', async ({ page }) => {
  let panel = await configuracion(page, 'Tipificación');
  await panel.getByRole('button', { name: 'Crear lista propia' }).click();
  await panel.getByRole('button', { name: 'Sí, crear' }).click();
  await expect(panel.getByText('Lista propia', { exact: true })).toBeVisible();
  await expect(panel.locator('table.resultados tbody tr')).toHaveCount(0); // nace vacía

  await panel.getByRole('button', { name: /Agregar opción/ }).first().click();
  const dlg = ventana(page, 'Nueva opción');
  await dlg.locator('input[name="nombre"]').fill('PRUEBA PLAYWRIGHT PREGUNTAS');
  for (const p of ['Folio', 'Sucursal']) {
    // Se cuenta ANTES del clic y se espera la pregunta nueva (si se cuenta después, a veces todavía no aparece).
    const preguntas = dlg.locator('input[aria-label^="Pregunta "]');
    const n = await preguntas.count();
    await dlg.getByRole('button', { name: /Agregar pregunta/ }).click();
    await expect(preguntas).toHaveCount(n + 1);
    await dlg.getByLabel(`Pregunta ${n + 1}`, { exact: true }).fill(p);
  }
  await dlg.getByRole('button', { name: 'Subir pregunta' }).last().click();
  await expect(dlg.getByLabel('Pregunta 1', { exact: true })).toHaveValue('Sucursal');
  await dlg.getByRole('button', { name: 'Quitar pregunta' }).last().click();
  await expect(dlg.locator('input[aria-label^="Pregunta "]')).toHaveCount(1);
  await dlg.getByRole('button', { name: 'Listo' }).click();

  // Vista previa: se prueba como la vería el gestor
  await panel.getByRole('button', { name: /Ver como lo ve el gestor/ }).first().click();
  const previa = panel.getByRole('region', { name: 'Vista previa' });
  await expect(previa).toBeVisible();
  await previa.getByRole('button', { name: 'Sí', exact: true }).click();
  await expect(previa.getByRole('button', { name: /Prueba playwright preguntas/i })).toBeVisible();

  // Descartar: no se guarda
  await panel.getByRole('button', { name: 'Descartar' }).click();
  await expect(panel.getByText(/prueba playwright preguntas/i)).toHaveCount(0);
  panel = await configuracion(page, 'Tipificación');
  await expect(panel.getByText(/prueba playwright preguntas/i)).toHaveCount(0);
  await panel.getByRole('button', { name: 'Volver a la lista general' }).click();
  await panel.getByRole('button', { name: 'Sí, volver' }).click();
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
});

test('config Tipificación general: con el permiso se puede abrir para editar y "Volver" sin cambiar nada', async ({ page }) => {
  const panel = await configuracion(page, 'Tipificación');
  const editar = panel.getByRole('button', { name: 'Editar la lista general' });
  await expect(editar).toBeVisible(); // el administrador de pruebas tiene el permiso
  await editar.click();
  await expect(panel.getByText('Lista general', { exact: true })).toBeVisible();
  await expect(panel.getByText('Lo que cambies aquí lo verán todas las campañas que no tienen lista propia.')).toBeVisible();
  await panel.getByRole('button', { name: new RegExp(`^Volver a ${CAMPANA}`) }).click();
  await expect(panel.getByText('Usa la lista general')).toBeVisible();
});

test('config Tipificación general: agregar una opción, guardar (la ven todas) y quitarla', async ({ page }) => {
  // Auditoría: "Guardar tipificación general" también tiene que probarse. Se agrega y se quita: la lista queda igual.
  const OPCION = /prueba playwright general/i;
  let panel = await configuracion(page, 'Tipificación');
  await panel.getByRole('button', { name: 'Editar la lista general' }).click();
  await expect(panel.getByText('Lista general', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: /Agregar opción/ }).first().click();
  const dlg = ventana(page, 'Nueva opción');
  await dlg.locator('input[name="nombre"]').fill('PRUEBA PLAYWRIGHT GENERAL');
  await dlg.getByRole('button', { name: 'Listo' }).click();
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();

  panel = await configuracion(page, 'Tipificación'); // se vuelve a leer de la base
  await panel.getByRole('button', { name: 'Editar la lista general' }).click();
  await expect(panel.getByText(OPCION)).toBeVisible();
  await panel.getByRole('button', { name: /^Quitar prueba playwright general/i }).click();
  await panel.getByRole('button', { name: 'Sí, quitar' }).click();
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();

  panel = await configuracion(page, 'Tipificación');
  await panel.getByRole('button', { name: 'Editar la lista general' }).click();
  await expect(panel.getByText(OPCION)).toHaveCount(0);
  await panel.getByRole('button', { name: new RegExp(`^Volver a ${CAMPANA}`) }).click();
});

test('receso programado: "Que regrese ya" libera a una sola persona', async ({ page, browser }) => {
  test.skip(new Date().getHours() >= 23, 'Cerca de medianoche el horario cruzaría de día');
  const panel = await configuracion(page, 'Recesos');
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  await panel.getByRole('button', { name: /Programar receso/ }).click();
  const editor = panel.locator('.panel-perfil').last();
  await editor.getByRole('textbox', { name: 'Nombre del receso' }).fill(RECESO); // su propio nombre (12/12/2026)
  await editor.locator('input[type="time"]').nth(0).fill(horaEn(-1));
  await editor.locator('input[type="time"]').nth(1).fill(horaEn(30));
  await editor.locator('select').nth(0).selectOption('fecha');
  await editor.getByRole('checkbox', { name: new RegExp(PERFIL, 'i') }).check();
  await editor.getByRole('button', { name: /Guardar/ }).click();
  const fila = panel.getByRole('row').filter({ hasText: new RegExp(RECESO, 'i') });
  await expect(fila).toHaveCount(1);

  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(empleado, usuario, contrasena);
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeVisible({ timeout: 60_000 });

  // El administrador ve quién está en el receso y lo deja regresar
  await page.reload();
  await page.getByRole('tab', { name: 'Recesos', exact: true }).click();
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  const filaR = page.getByRole('tabpanel', { name: 'Recesos' }).getByRole('row').filter({ hasText: new RegExp(RECESO, 'i') });
  await filaR.getByRole('button', { name: /en receso/ }).first().click();
  await page.getByRole('button', { name: 'Que regrese ya' }).first().click();
  await expect(empleado.getByRole('heading', { name: /Estás en receso/ })).toBeHidden({ timeout: 60_000 });
  await empleado.close();

  await filaR.getByRole('button', { name: 'Eliminar receso programado' }).click();
  await filaR.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(filaR).toHaveCount(0);
});

test('receso programado A MEDIA CAPTURA: avisa "termina y guarda", no lo interrumpe y empieza al guardar', async ({ page, browser }) => {
  test.skip(new Date().getHours() >= 23, 'Cerca de medianoche el horario cruzaría de día');
  // Reloj REAL (adelantar el reloj del navegador confunde el cálculo de los 5 minutos). El caso "no guardó y a los
  // 5 min entra igual; al regresar la captura sigue ahí" se verificó a mano el 10/12/2026 (tarda 5 min reales).
  // 1. El empleado está capturando: teléfono elegido, "No / No contesta" y comentario escrito, SIN guardar.
  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(empleado, usuario, contrasena);
  await cerrarAvisos(empleado, 1500);
  await empleado.goto('/gestion/nueva');
  await abrirCuenta(empleado, CUENTAS[1]);
  await elegirTelefono(empleado);
  const c = captura(empleado);
  await c.getByRole('button', { name: 'No', exact: true }).click();
  await c.getByRole('button', { name: 'No contesta', exact: true }).click();
  const comentario = comentarioPrueba('receso a media captura');
  await c.getByLabel('Comentario').fill(comentario);

  // 2. El administrador programa un receso que YA empezó
  const panel = await configuracion(page, 'Recesos');
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  await panel.getByRole('button', { name: /Programar receso/ }).click();
  const editor = panel.locator('.panel-perfil').last();
  await editor.getByRole('textbox', { name: 'Nombre del receso' }).fill(RECESO); // su propio nombre (12/12/2026)
  await editor.locator('input[type="time"]').nth(0).fill(horaEn(-1));
  await editor.locator('input[type="time"]').nth(1).fill(horaEn(30));
  await editor.locator('select').nth(0).selectOption('fecha');
  await editor.getByRole('checkbox', { name: new RegExp(PERFIL, 'i') }).check();
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  const fila = panel.getByRole('row').filter({ hasText: new RegExp(RECESO, 'i') });
  await expect(fila).toHaveCount(1);

  const enReceso = empleado.getByRole('heading', { name: /Estás en receso/ });
  let error: unknown;
  try {
    // 3. En su siguiente consulta (cada minuto) le avisa, y NO lo mete mientras captura
    await expect(empleado.getByText(/termina y guarda/)).toBeVisible({ timeout: 90_000 });
    await expect(enReceso).toHaveCount(0);
    // 4. Guarda: la gestión queda y el receso empieza en ese momento
    await c.getByRole('button', { name: /Guardar gestión/ }).click();
    await expect(historial(empleado)).toContainText(comentario);
    await expect(enReceso).toBeVisible({ timeout: 15_000 });
    // 5. El administrador lo termina: vuelve a trabajar
    await fila.getByRole('button', { name: 'Terminar ahora' }).click();
    await fila.getByRole('button', { name: 'Sí, terminar' }).click();
    await expect(enReceso).toBeHidden({ timeout: 60_000 });
  } catch (e) {
    error = e;
  }
  // Limpieza sin tapar el error original
  await empleado.close().catch(() => undefined);
  await fila.getByRole('button', { name: 'Eliminar receso programado' }).click().catch(() => undefined);
  await fila.getByRole('button', { name: 'Sí, eliminar' }).click().catch(() => undefined);
  if (error) throw error;
  await expect(fila).toHaveCount(0);
});

// ================================================================ DESACTIVAR LA CAMPAÑA
test('14. no se puede desactivar la campaña con personal activo', async ({ page }) => {
  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Editar/ }).click();
  const dlg = ventana(page, 'Editar campaña');
  await dlg.getByRole('switch').click();
  await expect(dlg.getByText(/personas activas|personal activo/).first()).toBeVisible();
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(dlg.getByText(/personal activo/)).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await expect(filaCampana(page, CAMPANA)).toContainText('Activa');
});

test('15. se da de baja al empleado y entonces sí se desactiva; luego se reactiva', async ({ page }) => {
  await entrarAdmin(page, CAMPANA); // Bajas muestra el personal de la campaña activa del administrador
  await page.goto('/administracion/bajas');
  await page.getByPlaceholder('Ej. blanco, supervisor, faltas').fill(BUSCAR_EMPLEADO);
  await page.getByRole('row').filter({ hasText: BUSCAR_EMPLEADO }).getByRole('button', { name: /Dar de baja/ }).click();
  await elegirPrimera(page, 'Causa de la baja');
  await page.getByLabel('Comentario', { exact: true }).fill('Prueba Playwright: baja para desactivar campaña');
  await page.getByRole('button', { name: 'Sí, dar de baja' }).click();
  await expect(page.getByText(/quedó dado de baja/)).toBeVisible();
  await cerrarAvisos(page);
  await asegurarCampanaPrueba(page); // el administrador regresa a su campaña de siempre

  await irACampanas(page);
  await filaCampana(page, CAMPANA).getByRole('button', { name: /Editar/ }).click();
  let dlg = ventana(page, 'Editar campaña');
  await dlg.getByRole('switch').click();
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(`Campaña ${CAMPANA} actualizada.`)).toBeVisible();
  await cerrarAvisos(page);
  await page.locator('mat-button-toggle[value="inactivas"]').click();
  await expect(filaCampana(page, CAMPANA)).toContainText('Inactiva');

  await filaCampana(page, CAMPANA).getByRole('button', { name: /Editar/ }).click();
  dlg = ventana(page, 'Editar campaña');
  await dlg.getByRole('switch').click();
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await cerrarAvisos(page, 2000);
  await page.locator('mat-button-toggle[value="activas"]').click(); // hasText 'Activas' también halla 'Inactivas'
  await expect(filaCampana(page, CAMPANA)).toContainText('Activa');
});

test('16. el empleado dado de baja ya no puede entrar', async ({ page }) => {
  await intentarEntrar(page, usuario, contrasena);
  await expect(page).toHaveURL(/\/acceso/);
  await expect(page.getByRole('alert')).toBeVisible();
});
