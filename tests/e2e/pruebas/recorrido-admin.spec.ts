import { test, expect, type Locator, type Page } from './base';
import {
  abrirCuenta, asegurarCampanaPrueba, avisoError, CAMPANA_PRUEBA, captura, cerrarAvisos, cerrarCuenta, comentarioPrueba, CUENTA_PRUEBA,
  elegirEnLista, elegirTelefono, entrar, entrarComo, entrarComoAdminEnCampanaPrueba, fechaEnDias, guardarGestion,
  llenarListas, ventana,
} from './ayudantes';
import { consultarBase, limpiarDatosDePrueba } from './limpieza';

// RECORRIDO DEL ADMINISTRADOR (y ROOT) (12/12/2026): lo que ninguna otra prueba tocaba en las pantallas de administración.
// Nada queda cambiado: lo que se crea se borra y lo que se cambia se descarta.
test.describe.configure({ mode: 'default' });

const uno = (sql: string) => consultarBase(sql)[0]?.[0] ?? '';

async function configuracion(page: Page, pestana: string): Promise<Locator> {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/configuracion');
  await expect(page.getByText(`Estás configurando ${CAMPANA_PRUEBA}`)).toBeVisible();
  await page.getByRole('tab', { name: pestana, exact: true }).click();
  return page.getByRole('tabpanel', { name: pestana });
}

function csv(nombre: string, filas: string[][]) {
  return { name: nombre, mimeType: 'text/csv', buffer: Buffer.from(filas.map((f) => f.join(',')).join('\r\n'), 'utf-8') };
}

// ================================================================ CARGA
test('carga: "Tipo de proceso" dice Cuadre y no se puede cambiar', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/carga-asignaciones');
  const tipo = page.getByLabel('Tipo de proceso');
  await expect(tipo).toHaveValue('Cuadre');
  await expect(tipo).toHaveAttribute('readonly'); // en la publicación sale readonly="true", en desarrollo vacío
  await expect(page.getByText('Es el único tipo de carga disponible.')).toBeVisible();
});

// ================================================================ LAYOUT
test('layout: al leer un archivo con una columna vacía, "Ocultar vacías" la esconde y la vuelve a mostrar (sin guardar)', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/campanas');
  await page.getByPlaceholder(/Buscar/).first().fill(CAMPANA_PRUEBA).catch(() => undefined);
  const fila = page.getByRole('row').filter({ has: page.getByRole('cell', { name: CAMPANA_PRUEBA, exact: true }) });
  await fila.getByRole('button', { name: /Layout/ }).click();
  const dlg = ventana(page, `Layout de ${CAMPANA_PRUEBA}`);
  const versionAntes = uno(`SELECT COUNT(*) FROM campanas.Layout l JOIN campanas.Campana k ON k.IdCampana = l.IdCampana WHERE k.Nombre = '${CAMPANA_PRUEBA}'`);

  await dlg.locator('input[type="file"]').setInputFiles(csv('zz-vacias.csv', [
    ['CUENTA', 'NOMBRE', 'SALDO', 'COLUMNA_VACIA'],
    ['1-00-0000-000001', 'UNO', '10.00', ''],
    ['1-00-0000-000002', 'DOS', '20.00', ''],
  ]));
  await expect(dlg.getByText(/Se leyó/)).toBeVisible();
  const columnas = dlg.getByRole('textbox', { name: 'Columna en el archivo' });
  const vacia = dlg.getByRole('checkbox', { name: /Ocultar vacías \(1\)/ });
  await expect(vacia).toBeVisible();
  const nombres = () => columnas.evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
  await expect.poll(nombres).toContain('COLUMNA_VACIA');
  const todas = await columnas.count();

  await vacia.check();
  await expect(columnas).toHaveCount(todas - 1);
  await expect.poll(nombres).not.toContain('COLUMNA_VACIA');
  await vacia.uncheck();
  await expect(columnas).toHaveCount(todas);
  await expect.poll(nombres).toContain('COLUMNA_VACIA');

  // Se cierra SIN guardar: no se crea versión nueva
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dlg).toHaveCount(0);
  expect(uno(`SELECT COUNT(*) FROM campanas.Layout l JOIN campanas.Campana k ON k.IdCampana = l.IdCampana WHERE k.Nombre = '${CAMPANA_PRUEBA}'`)).toBe(versionAntes);
});

// ================================================================ CONFIGURACIÓN · RECESOS
test('recesos: cambiar entre "Tipos de receso" y "Programados"', async ({ page }) => {
  const panel = await configuracion(page, 'Recesos');
  const tipos = page.locator('mat-button-toggle', { hasText: 'Tipos de receso' });
  const programados = page.locator('mat-button-toggle', { hasText: 'Programados' });
  await programados.click();
  await expect(panel.getByRole('button', { name: /Programar receso/ })).toBeVisible();
  await tipos.click();
  await expect(panel.getByRole('button', { name: /Programar receso/ })).toHaveCount(0);
  await expect(avisoError(page)).toBeHidden();
});

// 12/12/2026 (decisión del usuario): el receso programado lleva su PROPIO nombre; ya no se elige de "Tipos de receso".
const PROGRAMADO = 'PRUEBA PLAYWRIGHT JUNTA SEMANAL';
const PROGRAMADO_EDITADO = 'PRUEBA PLAYWRIGHT CAPACITACION';
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const programadoEnBase = (nombre: string) => uno(`SELECT TOP 1 Nombre + '|' + CONVERT(char(5), HoraInicio, 108) + '-' + CONVERT(char(5), HoraFin, 108)
  + '|' + ISNULL(CONVERT(varchar(10), Fecha, 23), '') + '|' + ISNULL(CAST(Dias AS varchar(5)), '') + '|' + CAST(Activo AS varchar(1))
  + '|' + CAST(EsParaTodos AS varchar(1)) + '|' + CAST((SELECT COUNT(*) FROM gestion.RecesoProgramadoPerfil x WHERE x.IdProgramado = p.IdProgramado) AS varchar(5))
  FROM gestion.RecesoProgramado p WHERE Nombre = '${nombre}' AND Eliminado = 0 ORDER BY IdProgramado DESC`);

/** Deja marcados exactamente esos días (el panel trae de lunes a viernes marcados). */
async function soloDias(editor: Locator, quiero: string[]): Promise<void> {
  const grupo = editor.getByRole('group', { name: 'Días de la semana' });
  for (const d of DIAS_SEMANA) {
    const b = grupo.getByRole('button', { name: d, exact: true });
    const debe = quiero.includes(d) ? 'true' : 'false';
    if ((await b.getAttribute('aria-pressed')) !== debe) await b.click();
    await expect(b).toHaveAttribute('aria-pressed', debe);
  }
}

test('receso programado con NOMBRE PROPIO: sin nombre no guarda; cada semana con días y "Todos"; no aparece en Tipos de receso', async ({ page }) => {
  const panel = await configuracion(page, 'Recesos');
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  await panel.getByRole('button', { name: /Programar receso/ }).click();
  const editor = panel.locator('.panel-perfil').last();
  const nombre = editor.getByRole('textbox', { name: 'Nombre del receso' });
  await expect(nombre).toHaveValue(''); // ya no hay lista de tipos: se escribe
  await expect(nombre).toHaveAttribute('placeholder', 'p. ej. Comida, Junta, Capacitación');

  // Sin nombre no guarda, y el porqué se QUEDA escrito en el panel (antes era un aviso que se cerraba solo)
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(editor.getByRole('alert')).toHaveText(/Escribe el nombre del receso\./);
  await page.waitForTimeout(5000);
  await expect(editor.getByRole('alert')).toHaveText(/Escribe el nombre del receso\./);
  // Con nombre pero sin horas: ahora dice que falta la hora
  await nombre.fill(`  ${PROGRAMADO}  `);
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(editor.getByRole('alert')).toContainText('Captura completa la hora de inicio');

  await editor.locator('input[type="time"]').nth(0).fill('03:00');
  await editor.locator('input[type="time"]').nth(1).fill('03:15');
  await editor.locator('select').nth(0).selectOption('semana');
  await soloDias(editor, ['Lun', 'Mié', 'Vie']);
  // "Todos": los perfiles quedan marcados y bloqueados
  await editor.getByRole('checkbox', { name: 'Todos' }).check();
  const perfiles = editor.locator('.perfiles-receso mat-checkbox').filter({ hasNotText: /^\s*Todos\s*$/ });
  if (await perfiles.count()) await expect(perfiles.first().getByRole('checkbox')).toBeDisabled();
  // Inactivo: así no le cae a nadie
  await editor.getByRole('checkbox', { name: 'Activo' }).uncheck();
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 1500);

  const fila = panel.getByRole('row').filter({ hasText: PROGRAMADO });
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText('Lun, Mié, Vie');
  await expect(fila).toContainText('Todos');
  // Nombre sin espacios de más; días = 1 + 4 + 16; inactivo; para todos; sin perfiles sueltos
  expect(programadoEnBase(PROGRAMADO)).toBe(`${PROGRAMADO}|03:00-03:15||21|0|1|0`);

  // No se volvió un "tipo de receso": el gestor no lo ve en su botón Receso
  await page.locator('mat-button-toggle', { hasText: 'Tipos de receso' }).click();
  await expect(panel.getByText(PROGRAMADO)).toHaveCount(0);
  expect(uno(`SELECT COUNT(*) FROM catalogos.TipoReceso WHERE Nombre = '${PROGRAMADO}'`)).toBe('0');
});

test('receso programado: EDITAR cambia nombre, horario, de semanal a una fecha y de "Todos" a un perfil; "Cancelar" no cambia nada', async ({ page }) => {
  const panel = await configuracion(page, 'Recesos');
  await page.locator('mat-button-toggle', { hasText: 'Programados' }).click();
  const fila = panel.getByRole('row').filter({ hasText: PROGRAMADO });
  test.skip((await fila.count()) === 0, 'Falta el receso de la prueba anterior.');
  const editor = panel.locator('.panel-perfil').last();

  // Cancelar: lo escrito no se guarda
  await fila.getByRole('button', { name: /Editar/ }).click();
  await expect(editor.getByRole('heading', { name: 'Editar receso programado' })).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'Nombre del receso' })).toHaveValue(PROGRAMADO);
  await editor.getByRole('textbox', { name: 'Nombre del receso' }).fill('NO SE DEBE GUARDAR');
  await editor.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel.getByText('NO SE DEBE GUARDAR')).toHaveCount(0);
  expect(programadoEnBase(PROGRAMADO)).toBe(`${PROGRAMADO}|03:00-03:15||21|0|1|0`);

  // Editar de verdad
  await fila.getByRole('button', { name: /Editar/ }).click();
  await editor.getByRole('textbox', { name: 'Nombre del receso' }).fill(PROGRAMADO_EDITADO);
  await editor.locator('input[type="time"]').nth(0).fill('04:00');
  await editor.locator('input[type="time"]').nth(1).fill('04:30');
  await editor.locator('select').nth(0).selectOption('fecha');
  await editor.locator('input[type="date"]').fill(fechaEnDias(1));
  await editor.getByRole('checkbox', { name: 'Todos' }).uncheck();
  const perfil = editor.locator('.perfiles-receso mat-checkbox').filter({ hasNotText: /^\s*Todos\s*$/ }).first();
  await perfil.getByRole('checkbox').check();
  await editor.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 1500);

  const editada = panel.getByRole('row').filter({ hasText: PROGRAMADO_EDITADO });
  await expect(editada).toHaveCount(1);
  const [a, m, d] = fechaEnDias(1).split('-');
  await expect(editada).toContainText(`Solo el ${d}/${m}/${a}`);
  await expect(panel.getByRole('row').filter({ hasText: PROGRAMADO })).toHaveCount(0);
  expect(programadoEnBase(PROGRAMADO_EDITADO)).toBe(`${PROGRAMADO_EDITADO}|04:00-04:30|${fechaEnDias(1)}||0|0|1`);
  // La auditoría guarda el nombre nuevo
  expect(uno(`SELECT TOP 1 Detalle FROM auditoria.Movimiento WHERE Accion = 'GUARDA_RECESO_PROGRAMADO' ORDER BY IdMovimiento DESC`))
    .toContain(PROGRAMADO_EDITADO);

  // Eliminar
  await editada.getByRole('button', { name: 'Eliminar receso programado' }).click();
  await editada.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(editada).toHaveCount(0);
  expect(programadoEnBase(PROGRAMADO_EDITADO)).toBe('');
});

// ================================================================ CONFIGURACIÓN · TIPIFICACIÓN
test('tipificación: "La promesa no puede ser mayor al saldo" se marca, avisa cambios sin guardar y "Descartar" lo regresa', async ({ page }) => {
  const panel = await configuracion(page, 'Tipificación');
  const tope = panel.getByRole('checkbox', { name: 'La promesa no puede ser mayor al saldo de la cuenta' });
  await expect(tope).toBeVisible();
  const antes = await tope.isChecked();
  await tope.click();
  await expect(tope).toBeChecked({ checked: !antes });
  await expect(panel.getByText(/Tienes cambios sin guardar/)).toBeVisible();
  await panel.getByRole('button', { name: 'Descartar' }).click();
  await expect(panel.getByText(/Tienes cambios sin guardar/)).toBeHidden();
  await expect(tope).toBeChecked({ checked: antes });
});

test('tipificación: "Ver como lo ve el gestor" muestra la vista previa y "Ocultar vista previa" la quita', async ({ page }) => {
  const panel = await configuracion(page, 'Tipificación');
  await panel.getByRole('button', { name: /Ver como lo ve el gestor/ }).click();
  const previa = panel.getByRole('region', { name: 'Vista previa' });
  await expect(previa).toBeVisible();
  await expect(previa.getByText('¿Tuviste contacto?')).toBeVisible();
  await panel.getByRole('button', { name: /Ocultar vista previa/ }).click();
  await expect(previa).toBeHidden();
});

// ================================================================ PROMESAS Y NEGOCIACIONES
test('promesas: en Cancelar, el campo "Motivo de la cancelación" y "No cancelar" (no cambia nada)', async ({ page, browser }) => {
  limpiarDatosDePrueba();
  const g = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entrar(g);
  await abrirCuenta(g);
  await elegirTelefono(g);
  const c = captura(g);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Parcial$/i }).click();
  await c.getByLabel('Monto', { exact: true }).fill('222.22');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(1));
  await llenarListas(c);
  await guardarGestion(g, comentarioPrueba('promesa admin no cancelar'));
  await cerrarCuenta(g);
  await g.context().close();

  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/promesas');
  await page.getByPlaceholder('Cuenta, cliente o gestor').fill(CUENTA_PRUEBA);
  const fila = page.getByRole('row').filter({ hasText: '222.22' });
  await fila.getByRole('button', { name: /Cancelar/ }).click();
  await page.getByLabel('Motivo de la cancelación').fill('Prueba Playwright: al final no');
  await page.getByRole('button', { name: 'No cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar cancelación' })).toHaveCount(0);
  await expect(fila).toBeVisible(); // sigue en Activas
  expect(uno(`SELECT TOP 1 ISNULL(CONVERT(varchar(19), p.FechaCancelacion, 120), 'NULL') FROM gestion.Promesa p
    JOIN cuentas.Cuenta c ON c.IdCuenta = p.IdCuenta WHERE c.NumeroCuenta = '${CUENTA_PRUEBA}' AND p.MontoPromesa = 222.22
    ORDER BY p.IdPromesa DESC`)).toBe('NULL');
  await cerrarAvisos(page);
});

// ================================================================ ROOT
test('ROOT · asignación: "Ver gente de" filtra por campaña y "Todas las campañas" las junta', async ({ page }) => {
  const usuario = process.env.E2E_ROOT_USUARIO;
  const contrasena = process.env.E2E_ROOT_CONTRASENA;
  test.skip(!usuario || !contrasena, 'Pon $env:E2E_ROOT_USUARIO y $env:E2E_ROOT_CONTRASENA para esta prueba.');
  await entrarComo(page, { usuario: usuario!, contrasena: contrasena! });
  await page.goto('/administracion/asignar-personal');
  await expect(page.getByRole('heading', { name: 'Asignación de cartera', level: 1 })).toBeVisible();

  const filas = page.locator('tr.mat-mdc-row');
  await elegirEnLista(page, 'Ver gente de', CAMPANA_PRUEBA);
  const n = await filas.count();
  for (let i = 0; i < n; i++) await expect(filas.nth(i).locator('td').nth(5)).toContainText(CAMPANA_PRUEBA);

  await elegirEnLista(page, 'Ver gente de', 'Todas las campañas');
  await expect(filas.first()).toBeVisible();
  const campanas = new Set((await filas.locator('td:nth-child(6)').allInnerTexts()).map((t) => t.trim()));
  expect(campanas.size).toBeGreaterThan(1);
  await expect(avisoError(page)).toBeHidden();
});

// 12/12/2026 (bug del usuario): ROOT guardaba una gestión y la API tronaba con 500 ("La sesión no tiene un empleado válido").
test('ROOT · gestión: ve la cuenta pero "Guardar gestión" está apagado y dice por qué; la API contesta 400 claro', async ({ page }) => {
  const usuario = process.env.E2E_ROOT_USUARIO;
  const contrasena = process.env.E2E_ROOT_CONTRASENA;
  test.skip(!usuario || !contrasena, 'Pon $env:E2E_ROOT_USUARIO y $env:E2E_ROOT_CONTRASENA para esta prueba.');
  await entrarComo(page, { usuario: usuario!, contrasena: contrasena! });
  await asegurarCampanaPrueba(page);
  await page.goto('/gestion/nueva');
  await abrirCuenta(page);
  await expect(page.getByRole('button', { name: /Guardar gestión/ })).toBeDisabled();
  await expect(page.getByRole('note')).toContainText('Estás como ROOT: puedes ver la cuenta, pero gestionar lo hace un usuario de empleado.');

  const idCuenta = uno(`SELECT IdCuenta FROM cuentas.Cuenta WHERE NumeroCuenta = '${CUENTA_PRUEBA}'`);
  const r = await page.request.post(`/api/gestion/cuentas/${idCuenta}/gestiones`, {
    data: { idCuenta: Number(idCuenta), idTipoGestion: 1, comentario: 'Prueba Playwright ROOT', telefonoMarcado: '5599990000', inbound: false },
    headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false,
  });
  expect(r.status()).toBe(400);
  expect(((await r.json()) as { title: string }).title).toContain('ROOT no es empleado');
  expect(uno(`SELECT COUNT(*) FROM gestion.Gestion g JOIN cuentas.Cuenta c ON c.IdCuenta = g.IdCuenta
    WHERE c.NumeroCuenta = '${CUENTA_PRUEBA}' AND g.Comentario = 'Prueba Playwright ROOT'`)).toBe('0');
  await cerrarCuenta(page);
});
