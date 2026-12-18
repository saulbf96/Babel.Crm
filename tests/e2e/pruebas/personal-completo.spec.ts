import { test, expect, type Page } from './base';
import {
  asegurarCampanaPrueba, avisoError, CAMPANA_PRUEBA, cerrarAvisos, contrasenaNueva, crearEmpleadoPrueba, descargar,
  elegirEnLista, elegirPrimera, entrarComoAdminEnCampanaPrueba, intentarEntrar, ventana, ventanaDe, type EmpleadoPrueba,
} from './ayudantes';
import { consultarBase, guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

// GUARDA: todo lo de Personal con su propio empleado "PLAYWRIGHT PERSONAL PRUEBA" (nunca un usuario real):
// Alta, Consulta de empleados, Bajas, Asignación de cartera, Usuarios y las reglas de la contraseña.
// La limpieza lo borra al empezar la siguiente corrida.
test.describe.configure({ mode: 'default' });

const OTRA_CAMPANA = process.env.E2E_OTRA_CAMPANA ?? 'KUBO'; // una campaña chica a la que el administrador tiene acceso
let { emp } = leerEstado('personal-completo', { emp: undefined as unknown as EmpleadoPrueba });

test.beforeAll(() => limpiarUnaVez('personal-completo'));

async function llenarAlta(page: Page, campana = CAMPANA_PRUEBA): Promise<void> {
  await page.getByLabel('Campañas', { exact: true }).click();
  await page.getByRole('option', { name: campana, exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Nombre', { exact: true }).fill('PLAYWRIGHT');
  await page.getByLabel('Apellido paterno', { exact: true }).fill('PERSONAL');
  await page.getByLabel('Apellido materno', { exact: true }).fill('PRUEBA');
  await elegirPrimera(page, 'Puesto');
  await elegirEnLista(page, 'Perfil de acceso', 'Gestor');
  await elegirPrimera(page, 'Sexo');
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
}

async function irA(page: Page, ruta: string, titulo: string): Promise<void> {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto(ruta);
  await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible();
}

const filaDe = (page: Page, texto: string) => page.getByRole('row').filter({ hasText: texto });

/** HH:MM de dentro de N minutos. La jornada máxima es de 12 h. */
function horaEn(minutos: number): string {
  const d = new Date(Date.now() + minutos * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const ENTRADA = horaEn(-120);
const SALIDA = horaEn(360);
const OTRA_ENTRADA = horaEn(-180);

// ================================================================ ALTA
test('alta: sin datos no deja dar de alta y dice qué falta; un nombre con números no se acepta', async ({ page }) => {
  await irA(page, '/administracion/alta-empleados', 'Alta de empleados');
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  for (const aviso of ['Elige al menos una campaña.', 'Ingresa el nombre.', 'Ingresa el apellido paterno.', 'Selecciona un puesto.']) {
    await expect(page.getByText(aviso)).toBeVisible();
  }
  await page.getByLabel('Nombre', { exact: true }).fill('JUAN123');
  await page.getByLabel('Nombre', { exact: true }).blur();
  await expect(page.getByText('Solo letras y espacios.').first()).toBeVisible();
  await expect(ventana(page, 'Empleado dado de alta')).toHaveCount(0);
  await page.getByRole('button', { name: /Limpiar/ }).click();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('');
});

test('alta del empleado de prueba: sale en "Altas registradas" y se descargan en Excel', async ({ page }) => {
  emp = await crearEmpleadoPrueba(page, 'PERSONAL');
  guardarEstado('personal-completo', { emp });
  await irA(page, '/administracion/alta-empleados', 'Alta de empleados');
  await expect(filaDe(page, emp.usuario)).toBeVisible();
  await expect(filaDe(page, emp.usuario)).toContainText('Activo');
  const excel = await descargar(page, () => page.getByRole('button', { name: /Excel/ }).click());
  expect(excel.nombre).toMatch(/\.xlsx$/);
  expect(excel.bytes).toBeGreaterThan(1000);
});

test('altas registradas: cambiar el rango de fechas y regresar a "Esta semana"', async ({ page }) => {
  await irA(page, '/administracion/alta-empleados', 'Alta de empleados');
  const estaSemana = page.getByRole('button', { name: 'Esta semana' });
  await expect(estaSemana).toBeDisabled(); // ya está en esta semana
  const hace = new Date(); hace.setDate(hace.getDate() - 40);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Desde', { exact: true }).fill(iso(hace));
  await page.getByLabel('Desde', { exact: true }).dispatchEvent('change');
  await expect(estaSemana).toBeEnabled();
  await expect(filaDe(page, emp.usuario)).toBeVisible(); // la de hoy sigue entrando en el rango
  await estaSemana.click();
  await expect(estaSemana).toBeDisabled();
  await expect(avisoError(page)).toBeHidden();
});

test('la misma persona otra vez: avisa que ya está registrada y NO la da de alta', async ({ page }) => {
  await irA(page, '/administracion/alta-empleados', 'Alta de empleados');
  await llenarAlta(page);
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(page.getByRole('heading', { name: 'Esta persona ya está registrada. No se dio de alta.' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(`Ya está en ${CAMPANA_PRUEBA}.`);
  await page.getByRole('alert').getByRole('button', { name: 'Cancelar' }).click();
  await expect(ventana(page, 'Empleado dado de alta')).toHaveCount(0);
});

test('alta desde OTRA campaña: "Darle acceso también" le agrega esa campaña', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await asegurarCampanaPrueba(page, OTRA_CAMPANA);
  await page.goto('/administracion/alta-empleados');
  await llenarAlta(page, OTRA_CAMPANA);
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(page.getByRole('heading', { name: 'Esta persona ya está registrada. No se dio de alta.' })).toBeVisible();
  await page.getByRole('button', { name: /Darle acceso también/ }).click();
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 2000);
  await asegurarCampanaPrueba(page); // el administrador regresa a su campaña

  // Ahora el empleado puede cambiarse a esa campaña
  const p = await ventanaDe(page, emp);
  // Sin abrir la pantalla: si su puesto no tiene "Cambiar cartera", el CRM le cierra la sesión (SIN_PERMISO_URL).
  const sesion = await (await p.request.get('/api/carteras')).json() as { nombre: string }[];
  expect(sesion.map((c) => c.nombre)).toContain(OTRA_CAMPANA);
  await p.context().close();
});

// ================================================================ CONSULTA DE EMPLEADOS
test('consulta: busca, filtra por estatus y descarga en Excel', async ({ page }) => {
  await irA(page, '/administracion/empleados', 'Consulta de empleados');
  const buscar = page.getByPlaceholder('Ej. blanco, supervisor, banco azteca');
  await buscar.fill(emp.nombre);
  await expect(filaDe(page, emp.usuario)).toBeVisible();
  await page.locator('mat-button-toggle', { hasText: 'Inactivos' }).click();
  await expect(filaDe(page, emp.usuario)).toHaveCount(0); // está activo
  await page.locator('mat-button-toggle', { hasText: 'Todos' }).click();
  await expect(filaDe(page, emp.usuario)).toBeVisible();
  await page.locator('mat-button-toggle', { hasText: 'Activos' }).first().click();
  const excel = await descargar(page, () => page.getByRole('button', { name: /Excel/ }).click());
  expect(excel.bytes).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
  await expect(buscar).toHaveValue('');
});

test('consulta: editar puesto y horario se queda guardado; "Cancelar" no guarda', async ({ page }) => {
  await irA(page, '/administracion/empleados', 'Consulta de empleados');
  await page.getByPlaceholder('Ej. blanco, supervisor, banco azteca').fill(emp.nombre);
  await filaDe(page, emp.usuario).getByRole('button', { name: /Editar/ }).click();
  await expect(page.getByRole('heading', { name: `Editar a ${emp.nombre}` })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).uncheck();
  // Un horario que incluye la hora actual: si la prueba fallara a medias, el empleado de prueba podría seguir entrando.
  await page.getByLabel('Hora de entrada', { exact: true }).fill(ENTRADA);
  await page.getByLabel('Hora de salida', { exact: true }).fill(SALIDA);
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(page.getByRole('button', { name: /Guardar cambios/ })).toBeHidden();
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 1500);
  await expect(filaDe(page, emp.usuario)).toContainText(ENTRADA);

  // Cancelar: lo escrito no se guarda
  await filaDe(page, emp.usuario).getByRole('button', { name: /Editar/ }).click();
  await page.getByLabel('Hora de entrada', { exact: true }).fill(OTRA_ENTRADA);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.reload();
  await page.getByPlaceholder('Ej. blanco, supervisor, banco azteca').fill(emp.nombre);
  await expect(filaDe(page, emp.usuario)).toContainText(ENTRADA);
  await expect(filaDe(page, emp.usuario)).not.toContainText(OTRA_ENTRADA);

  // Lo regresa sin restricción para las demás pruebas
  await filaDe(page, emp.usuario).getByRole('button', { name: /Editar/ }).click();
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(page.getByRole('button', { name: /Guardar cambios/ })).toBeHidden();
});

test('consulta: a un empleado de otra campaña no lo deja editar y dice por qué', async ({ page }) => {
  // El empleado de prueba también tiene acceso a la otra campaña ("Darle acceso también"), pero su campaña
  // principal es la de prueba: estando en la otra, el administrador lo ve y NO lo puede editar.
  await entrarComoAdminEnCampanaPrueba(page);
  await asegurarCampanaPrueba(page, OTRA_CAMPANA);
  await page.goto('/administracion/empleados');
  await page.getByPlaceholder('Ej. blanco, supervisor, banco azteca').fill(emp.nombre);
  const fila = page.locator('tr').filter({ hasText: emp.usuario });
  await expect(fila).toBeVisible();
  await expect(fila.getByRole('button', { name: /Editar/ })).toBeDisabled();
  // El texto de ayuda (el que sale al pasar el mouse) también queda como descripción para lectores de pantalla.
  await expect(fila.locator('.mat-mdc-tooltip-trigger').filter({ has: page.locator('button[disabled]') }).first())
    .toHaveAccessibleDescription(new RegExp(`Pertenece a la cartera ${CAMPANA_PRUEBA}`));
  await asegurarCampanaPrueba(page);
});

// ================================================================ "MOVERLO A <mi campaña>" (12/12/2026)
// Antes fallaba SIEMPRE (buscaba al empleado en MI campaña). Ahora: se puede si también tengo acceso a la suya.
const principalDe = (usuario: string) => consultarBase(`SELECT k.Nombre FROM personal.EmpleadoCampana ec
  JOIN campanas.Campana k ON k.IdCampana = ec.IdCampana JOIN seguridad.Usuario u ON u.IdEmpleado = ec.IdEmpleado
  WHERE u.Usuario = '${usuario}' AND ec.EsPrincipal = 1 AND ec.Activo = 1`).map((f) => f[0]);

async function moverDesdeAlta(page: Page, destino: string): Promise<void> {
  await asegurarCampanaPrueba(page, destino);
  await page.goto('/administracion/alta-empleados');
  await llenarAlta(page, destino);
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(page.getByRole('heading', { name: 'Esta persona ya está registrada. No se dio de alta.' })).toBeVisible();
  const mover = page.getByRole('alert').getByRole('button', { name: `Moverlo a ${destino}` });
  await expect(mover).toBeVisible(); // tengo acceso a la campaña donde está
  await mover.click();
  await expect(avisoError(page)).toBeHidden();
  await expect(page.getByText(new RegExp(`ahora está en ${destino}\\.`))).toBeVisible();
  await cerrarAvisos(page, 2000);
  await expect.poll(() => principalDe(emp.usuario)).toEqual([destino]);
  const mov = consultarBase(`SELECT TOP 1 m.Usuario + '|' + m.Detalle FROM auditoria.Movimiento m
    JOIN seguridad.Usuario u ON CAST(u.IdEmpleado AS varchar(20)) = m.IdEntidad
    WHERE m.Accion = 'ASIGNA_CARTERA' AND u.Usuario = '${emp.usuario}' ORDER BY m.IdMovimiento DESC`)[0]?.join('|') ?? '';
  expect(mov).toContain(`después: ${destino}`);
}

test('alta: "Moverlo a <mi campaña>" trae a la persona registrada en otra campaña (ida y vuelta) y queda en auditoría', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  expect(principalDe(emp.usuario)).toEqual([CAMPANA_PRUEBA]);
  await moverDesdeAlta(page, OTRA_CAMPANA);   // de la de prueba → a la otra
  await moverDesdeAlta(page, CAMPANA_PRUEBA); // y de regreso
  await asegurarCampanaPrueba(page);
});

test('"Moverlo a": sin permiso de Asignación de cartera la API no deja (403); sin acceso a su campaña la base no deja', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  // El empleado de prueba es Gestor: no tiene el permiso
  const p = await ventanaDe(page, emp);
  const idEmp = consultarBase(`SELECT IdEmpleado FROM seguridad.Usuario WHERE Usuario = '${emp.usuario}'`)[0][0];
  expect((await p.request.post(`/api/carteras/traer/${idEmp}`, { headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false })).status()).toBe(403);
  await p.context().close();

  // Sin acceso: el empleado de prueba (solo tiene SU campaña) intenta traer a alguien que está en otra campaña.
  // Se arma en una transacción que se deshace: nada queda cambiado.
  const r = consultarBase(`
    DECLARE @mueve int = (SELECT IdUsuario FROM seguridad.Usuario WHERE Usuario = '${emp.usuario}');
    DECLARE @k smallint = (SELECT IdCampana FROM campanas.Campana WHERE Nombre = '${CAMPANA_PRUEBA}');
    DECLARE @fuera smallint = (SELECT MIN(IdCampana) FROM campanas.Campana WHERE Activo = 1
                               AND IdCampana NOT IN (SELECT IdCartera FROM campanas.FN_CARTERAS_USUARIO(@mueve)));
    DECLARE @otro int = (SELECT TOP 1 ec.IdEmpleado FROM personal.EmpleadoCampana ec JOIN personal.Empleado e ON e.IdEmpleado = ec.IdEmpleado
                         WHERE ec.IdCampana = @k AND ec.EsPrincipal = 1 AND ec.Activo = 1 AND e.Activo = 1
                           AND ec.IdEmpleado <> (SELECT IdEmpleado FROM seguridad.Usuario WHERE IdUsuario = @mueve)
                           AND NOT EXISTS (SELECT 1 FROM cuentas.Cuenta c WHERE c.IdEmpleadoAsignado = ec.IdEmpleado AND c.Activo = 1));
    DECLARE @x TABLE (a int, o int, m nvarchar(400));
    BEGIN TRAN;
    BEGIN TRY
      INSERT @x EXEC campanas.USP_ASIGNA_PERSONAL @IdsEmpleados = @otro, @IdCartera = @fuera, @IdUsuario = @mueve, @Usuario = 'PRUEBA';
      INSERT @x EXEC campanas.USP_ASIGNA_PERSONAL @IdsEmpleados = @otro, @IdCartera = @k, @IdUsuario = @mueve, @Usuario = 'PRUEBA', @DeMisCampanas = 1;
      SELECT 'MOVIO';
    END TRY BEGIN CATCH SELECT CAST(ERROR_NUMBER() AS varchar(10)) END CATCH;
    IF @@TRANCOUNT > 0 ROLLBACK;`);
  test.skip(r.length === 0 || r.at(-1)?.[0] === '50011', 'No hay otra persona libre en la campaña de prueba para armar el caso.');
  expect(r.at(-1)?.[0]).toBe('50014');
});

// ================================================================ USUARIOS
test('usuarios: bloquear y "Solo bloqueados" lo muestra; desbloquear; el admin no se restablece a sí mismo', async ({ page }) => {
  await irA(page, '/administracion/usuarios', 'Usuarios');
  const buscar = page.getByPlaceholder('Usuario, nombre, puesto o campaña');
  await buscar.fill(emp.usuario);
  await filaDe(page, emp.usuario).getByRole('button', { name: /Bloquear/ }).click();
  await expect(page.getByText(`${emp.usuario} bloqueado.`)).toBeVisible();
  await cerrarAvisos(page);
  await page.getByRole('checkbox', { name: 'Solo bloqueados' }).check();
  await expect(filaDe(page, emp.usuario)).toBeVisible();
  await filaDe(page, emp.usuario).getByRole('button', { name: /Desbloquear/ }).click();
  await expect(page.getByText(`${emp.usuario} desbloqueado.`)).toBeVisible();
  await cerrarAvisos(page);
  await page.getByRole('button', { name: /Actualizar/ }).click();
  await expect(filaDe(page, emp.usuario)).toHaveCount(0); // ya no está bloqueado
  await page.getByRole('checkbox', { name: 'Solo bloqueados' }).uncheck();

  const yo = (await (await page.request.get('/api/sesion')).json() as { usuario: string }).usuario;
  await buscar.fill(yo);
  await expect(filaDe(page, yo).first()).toBeVisible();
  await expect(filaDe(page, yo).first().getByRole('button', { name: /Restablecer contraseña/ })).toHaveCount(0);
});

// ================================================================ CONTRASEÑA
test('cambio de contraseña: no se puede saltar y sus reglas (corta, no coinciden, igual a la anterior)', async ({ page, browser }) => {
  // El administrador le restablece la contraseña: queda una temporal que obliga a cambiarla
  await irA(page, '/administracion/usuarios', 'Usuarios');
  await page.getByPlaceholder('Usuario, nombre, puesto o campaña').fill(emp.usuario);
  await filaDe(page, emp.usuario).getByRole('button', { name: /Restablecer contraseña/ }).click();
  await ventana(page, 'Restablecer contraseña').getByRole('button', { name: 'Restablecer' }).click();
  const cred = ventana(page, /Restablecer contraseña/).locator('code');
  await expect(cred).toHaveCount(2);
  const temporal = (await cred.nth(1).innerText()).trim();
  await ventana(page, /Restablecer contraseña/).getByRole('button', { name: 'Entendido' }).click();

  const p = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(p, emp.usuario, temporal);
  await expect(p).toHaveURL(/cambiar-contrasena/);
  // No se la puede saltar escribiendo otra dirección
  for (const ruta of ['/gestion/nueva', '/inicio', '/administracion/empleados']) {
    await p.goto(ruta);
    await expect(p).toHaveURL(/cambiar-contrasena/);
  }
  const nueva = p.getByLabel('Contraseña nueva', { exact: true });
  const confirmar = p.getByLabel('Confirmar contraseña', { exact: true });
  const guardar = p.getByRole('button', { name: 'Guardar contraseña' });

  // Muy corta / sin lo que pide: la lista de requisitos no se cumple y no avanza
  await nueva.fill('abc');
  await confirmar.fill('abc');
  await expect(p.locator('.requisitos li.ok')).not.toHaveCount(5);
  await guardar.click();
  await expect(p).toHaveURL(/cambiar-contrasena/);

  // No coinciden
  await nueva.fill(contrasenaNueva());
  await confirmar.fill('OtraDistinta1!');
  await confirmar.blur();
  await expect(p.getByText('Las contraseñas no coinciden.')).toBeVisible();
  await guardar.click();
  await expect(p).toHaveURL(/cambiar-contrasena/);

  // Igual a la actual (la temporal)
  await nueva.fill(temporal);
  await confirmar.fill(temporal);
  await guardar.click();
  await expect(p.getByRole('alert')).toBeVisible();
  await expect(p).toHaveURL(/cambiar-contrasena/);

  // Buena: entra
  const buena = contrasenaNueva();
  await nueva.fill(buena);
  await confirmar.fill(buena);
  await guardar.click();
  await expect(p).not.toHaveURL(/cambiar-contrasena|acceso/);
  emp.contrasena = buena;
  guardarEstado('personal-completo', { emp });
  await p.context().close();
});

// ================================================================ ASIGNACIÓN DE CARTERA
test('asignación: pasar al empleado a otra campaña (Cancelar no cambia; Confirmar sí) y regresarlo', async ({ page }) => {
  await irA(page, '/administracion/asignar-personal', 'Asignación de cartera');
  const buscar = page.getByPlaceholder('Ej. nombre, usuario, puesto o campaña');
  const mover = async (destino: string, confirmar: boolean) => {
    await buscar.fill(emp.usuario);
    await elegirEnLista(page, 'Campaña destino', destino);
    await page.getByRole('checkbox', { name: `Marcar a ${emp.nombre}` }).check();
    await page.getByRole('button', { name: /Cambiar campaña \(1\)/ }).click();
    const dlg = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Cambiar campaña principal' }) });
    await expect(dlg).toContainText(destino);
    await dlg.getByRole('button', { name: confirmar ? /Confirmar/ : 'Cancelar' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(avisoError(page)).toBeHidden();
    await cerrarAvisos(page, 1500);
  };

  // Cancelar: sigue en la campaña de prueba
  await mover(OTRA_CAMPANA, false);
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toBeVisible();

  // Confirmar: ya no sale con la gente de esta campaña (el administrador solo ve la de su campaña)
  await mover(OTRA_CAMPANA, true);
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toHaveCount(0);

  // Desde la otra campaña sí sale, y de ahí se regresa a la de prueba
  await asegurarCampanaPrueba(page, OTRA_CAMPANA);
  await page.goto('/administracion/asignar-personal');
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toBeVisible();
  await mover(CAMPANA_PRUEBA, true);
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toHaveCount(0);

  await asegurarCampanaPrueba(page);
  await page.goto('/administracion/asignar-personal');
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toBeVisible();
});

test('asignación: "Marcar a todos" marca solo a quien se puede; quien tiene cuentas no se puede marcar', async ({ page }) => {
  await irA(page, '/administracion/asignar-personal', 'Asignación de cartera');
  await elegirEnLista(page, 'Campaña destino', OTRA_CAMPANA);
  await page.getByPlaceholder('Ej. nombre, usuario, puesto o campaña').fill('PLAYWRIGHT');
  await page.getByRole('checkbox', { name: 'Marcar a todos' }).check();
  await expect(page.getByRole('button', { name: /Cambiar campaña \([1-9]\d*\)/ })).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Marcar a todos' }).uncheck();
  await expect(page.getByRole('button', { name: /Cambiar campaña \(0\)/ })).toBeDisabled();

  // A quien ya está en la campaña destino no se le puede marcar, y al pasar el mouse dice por qué
  await elegirEnLista(page, 'Campaña destino', CAMPANA_PRUEBA);
  const casilla = page.getByRole('checkbox', { name: `Marcar a ${emp.nombre}` });
  await expect(casilla).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Marcar a todos' }).click({ force: true });
  await expect(casilla).not.toBeChecked();
  await expect(page.locator('tr').filter({ hasText: emp.usuario }).locator('.mat-mdc-tooltip-trigger').filter({ has: page.locator('mat-checkbox') }).first())
    .toHaveAccessibleDescription(`Ya está en ${CAMPANA_PRUEBA}.`);
});

// ================================================================ CAMPAÑAS ADICIONALES (12/12/2026)
// Una tercera campaña chica (ni la de prueba ni la otra) con al menos una cuenta activa sin gestor asignado.
// Se busca al correr la prueba (no al listarlas), y una sola vez.
let terceraCache: string | undefined;
const tercera = (): string => (terceraCache ??= process.env.E2E_TERCERA_CAMPANA ?? consultarBase(`SELECT TOP 1 k.Nombre FROM campanas.Campana k
  WHERE k.Activo = 1 AND k.Nombre NOT IN ('${CAMPANA_PRUEBA}', '${OTRA_CAMPANA}') AND k.Nombre NOT LIKE 'ZZ%'
    AND EXISTS (SELECT 1 FROM cuentas.Cuenta c WHERE c.IdCampana = k.IdCampana AND c.Activo = 1 AND c.IdEmpleadoAsignado IS NULL)
  ORDER BY (SELECT COUNT(*) FROM cuentas.Cuenta c WHERE c.IdCampana = k.IdCampana), k.Nombre`)[0]?.[0] ?? '');

const idEmpleado = () => Number(consultarBase(`SELECT IdEmpleado FROM seguridad.Usuario WHERE Usuario = '${emp.usuario}'`)[0][0]);
/** Campañas activas del empleado en la base: "NOMBRE:principal(1/0)". */
const campanasEnBase = () => consultarBase(`SELECT k.Nombre + ':' + CAST(ec.EsPrincipal AS varchar(1)) FROM personal.EmpleadoCampana ec
  JOIN campanas.Campana k ON k.IdCampana = ec.IdCampana WHERE ec.IdEmpleado = ${idEmpleado()} AND ec.Activo = 1 ORDER BY k.Nombre`).map((f) => f[0]);
/** Campañas a las que el empleado se puede cambiar (lo que ve en "Cambio de cartera"). */
async function campanasDelEmpleado(page: Page): Promise<string[]> {
  const p = await ventanaDe(page, emp);
  const lista = await (await p.request.get('/api/carteras')).json() as { nombre: string }[];
  await p.context().close();
  return lista.map((c) => c.nombre);
}
async function abrirEdicion(page: Page): Promise<void> {
  await irA(page, '/administracion/empleados', 'Consulta de empleados');
  await page.getByPlaceholder('Ej. blanco, supervisor, banco azteca').fill(emp.nombre);
  await filaDe(page, emp.usuario).getByRole('button', { name: /Editar/ }).click();
  await expect(page.getByRole('heading', { name: `Editar a ${emp.nombre}` })).toBeVisible();
  await expect(page.getByText('Cargando campañas…')).toBeHidden();
}
const adicionales = (page: Page) => page.getByRole('combobox', { name: 'Campañas adicionales' });
const opcionCampana = (page: Page, nombre: string) => page.getByRole('option', { name: new RegExp(`^${nombre}(\\s|$)`) });

test('editar: agregarle una campaña adicional la guarda y el empleado ya se puede cambiar a ella', async ({ page }) => {
  const TERCERA = tercera();
  test.skip(!TERCERA, 'No hay una tercera campaña con cuentas libres.');
  await abrirEdicion(page);
  await expect(page.getByText(`Campaña principal: ${CAMPANA_PRUEBA}`)).toBeVisible();
  await adicionales(page).click();
  // La principal NO sale como opción de adicional
  await expect(opcionCampana(page, CAMPANA_PRUEBA)).toHaveCount(0);
  await opcionCampana(page, TERCERA).click();
  await page.keyboard.press('Escape');
  await expect(adicionales(page)).toContainText(TERCERA);
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(page.getByRole('button', { name: /Guardar cambios/ })).toBeHidden();
  await expect(avisoError(page)).toBeHidden();

  expect(campanasEnBase()).toEqual(expect.arrayContaining([`${CAMPANA_PRUEBA}:1`, `${TERCERA}:0`]));
  expect(await campanasDelEmpleado(page)).toContain(TERCERA);
  // La auditoría dice antes y después
  const [mov] = consultarBase(`SELECT TOP 1 Detalle FROM auditoria.Movimiento WHERE Accion = 'CAMPANAS_EMPLEADO'
    AND IdEntidad = '${idEmpleado()}' ORDER BY IdMovimiento DESC`);
  expect(mov?.[0] ?? '').toContain(TERCERA);
});

test('editar: una campaña adicional donde tiene cuentas sale bloqueada con cuántas tiene y no se puede quitar', async ({ page }) => {
  const TERCERA = tercera();
  test.skip(!TERCERA, 'No hay una tercera campaña con cuentas libres.');
  // Se le asigna UNA cuenta libre de esa campaña (sin gestor) y al final se deja libre otra vez.
  const [[idCuenta]] = consultarBase(`SELECT TOP 1 c.IdCuenta FROM cuentas.Cuenta c JOIN campanas.Campana k ON k.IdCampana = c.IdCampana
    WHERE k.Nombre = '${TERCERA}' AND c.Activo = 1 AND c.IdEmpleadoAsignado IS NULL ORDER BY c.IdCuenta`);
  consultarBase(`UPDATE cuentas.Cuenta SET IdEmpleadoAsignado = ${idEmpleado()} WHERE IdCuenta = ${Number(idCuenta)} AND IdEmpleadoAsignado IS NULL`);
  try {
    await abrirEdicion(page);
    await adicionales(page).click();
    const opcion = opcionCampana(page, TERCERA);
    await expect(opcion).toContainText('1 cuentas');
    await expect(opcion).toHaveAttribute('aria-disabled', 'true');
    await expect(opcion).toHaveAttribute('aria-selected', 'true');
    await opcion.click({ force: true }); // aunque le den clic, sigue marcada
    await expect(opcion).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    expect(campanasEnBase()).toContain(`${TERCERA}:0`);
  } finally {
    consultarBase(`UPDATE cuentas.Cuenta SET IdEmpleadoAsignado = NULL WHERE IdCuenta = ${Number(idCuenta)} AND IdEmpleadoAsignado = ${idEmpleado()}`);
  }
});

test('asignación: al cambiarlo de campaña dice "Se lleva sus adicionales" y la adicional se queda', async ({ page }) => {
  const TERCERA = tercera();
  test.skip(!TERCERA, 'No hay una tercera campaña con cuentas libres.');
  await irA(page, '/administracion/asignar-personal', 'Asignación de cartera');
  const buscar = page.getByPlaceholder('Ej. nombre, usuario, puesto o campaña');
  await buscar.fill(emp.usuario);
  await expect(filaDe(page, emp.usuario)).toContainText(TERCERA); // columna "Adicionales"
  await elegirEnLista(page, 'Campaña destino', OTRA_CAMPANA);
  await page.getByRole('checkbox', { name: `Marcar a ${emp.nombre}` }).check();
  await page.getByRole('button', { name: /Cambiar campaña \(1\)/ }).click();
  const dlg = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Cambiar campaña principal' }) });
  await expect(dlg).toContainText('sus campañas adicionales se van con él');
  await expect(dlg.getByText(/Se lleva sus adicionales:/)).toContainText(TERCERA);
  await dlg.getByRole('button', { name: /Confirmar/ }).click();
  await expect(dlg).toHaveCount(0);
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 1500);

  // Principal nueva = la otra; la de prueba se quitó; la adicional sigue
  const ahora = campanasEnBase();
  expect(ahora).toContain(`${OTRA_CAMPANA}:1`);
  expect(ahora).toContain(`${TERCERA}:0`);
  expect(ahora.some((c) => c.startsWith(`${CAMPANA_PRUEBA}:`))).toBe(false);
  const [mov] = consultarBase(`SELECT TOP 1 Detalle FROM auditoria.Movimiento WHERE Accion = 'ASIGNA_CARTERA'
    AND IdEntidad = '${idEmpleado()}' ORDER BY IdMovimiento DESC`);
  expect(mov?.[0] ?? '').toContain(OTRA_CAMPANA);

  // Se regresa a la de prueba (desde la otra campaña) y la adicional sigue ahí
  await asegurarCampanaPrueba(page, OTRA_CAMPANA);
  await page.goto('/administracion/asignar-personal');
  await buscar.fill(emp.usuario);
  await elegirEnLista(page, 'Campaña destino', CAMPANA_PRUEBA);
  await page.getByRole('checkbox', { name: `Marcar a ${emp.nombre}` }).check();
  await page.getByRole('button', { name: /Cambiar campaña \(1\)/ }).click();
  await dlg.getByRole('button', { name: /Confirmar/ }).click();
  await expect(dlg).toHaveCount(0);
  await cerrarAvisos(page, 1500);
  await asegurarCampanaPrueba(page);
  expect(campanasEnBase()).toEqual(expect.arrayContaining([`${CAMPANA_PRUEBA}:1`, `${TERCERA}:0`]));
});

test('editar: quitarle la campaña adicional (sin cuentas) la quita y ya no se puede cambiar a ella', async ({ page }) => {
  const TERCERA = tercera();
  test.skip(!TERCERA, 'No hay una tercera campaña con cuentas libres.');
  await abrirEdicion(page);
  await adicionales(page).click();
  const opcion = opcionCampana(page, TERCERA);
  await expect(opcion).toHaveAttribute('aria-selected', 'true');
  await opcion.click();
  await expect(opcion).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(page.getByRole('button', { name: /Guardar cambios/ })).toBeHidden();
  await expect(avisoError(page)).toBeHidden();

  expect(campanasEnBase().some((c) => c.startsWith(`${TERCERA}:`))).toBe(false);
  expect(await campanasDelEmpleado(page)).not.toContain(TERCERA);
});

// ================================================================ BAJAS
test('bajas: sin causa ni comentario no deja; "Volver" no da de baja', async ({ page }) => {
  await irA(page, '/administracion/bajas', 'Bajas de personal');
  await page.getByPlaceholder('Ej. blanco, supervisor, faltas').fill(emp.nombre);
  await filaDe(page, emp.nombre).getByRole('button', { name: /Dar de baja/ }).click();
  await page.getByRole('button', { name: 'Sí, dar de baja' }).click();
  await expect(page.getByText('Selecciona la causa.')).toBeVisible();
  await expect(page.getByText(/Escribe al menos \d+ caracteres/)).toBeVisible();
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(filaDe(page, emp.nombre)).toContainText('Activo');
});

test('bajas: da de baja, "Ver detalle" muestra causa y comentario, filtra y descarga Excel; luego lo reactiva', async ({ page }) => {
  await irA(page, '/administracion/bajas', 'Bajas de personal');
  const buscar = page.getByPlaceholder('Ej. blanco, supervisor, faltas');
  await buscar.fill(emp.nombre);
  await filaDe(page, emp.nombre).getByRole('button', { name: /Dar de baja/ }).click();
  await elegirPrimera(page, 'Causa de la baja');
  await page.getByLabel('Comentario', { exact: true }).fill('Prueba Playwright: baja para revisar el detalle');
  await page.getByRole('button', { name: 'Sí, dar de baja' }).click();
  await expect(page.getByText(/quedó dado de baja/)).toBeVisible();
  await cerrarAvisos(page);

  await page.locator('mat-button-toggle', { hasText: 'Dados de baja' }).click();
  await buscar.fill(emp.nombre);
  await filaDe(page, emp.nombre).getByRole('button', { name: 'Ver detalle' }).click();
  const detalle = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: `Baja de ${emp.nombre}` }) });
  await expect(detalle).toContainText('baja para revisar el detalle');
  await expect(detalle).toContainText('Registró la baja');
  await detalle.getByRole('button', { name: 'Cerrar', exact: true }).click();

  const excel = await descargar(page, () => page.getByRole('button', { name: /Excel/ }).click());
  expect(excel.bytes).toBeGreaterThan(1000);

  // Dado de baja: ya no entra
  const p = await (await page.context().browser()!.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(p, emp.usuario, emp.contrasena);
  await expect(p).toHaveURL(/\/acceso/);
  await p.context().close();

  // Reactivar
  await filaDe(page, emp.nombre).getByRole('button', { name: /Reactivar/ }).click();
  await page.getByLabel('Comentario', { exact: true }).fill('Prueba Playwright: reactivación automática');
  await page.getByRole('button', { name: 'Sí, reactivar' }).click();
  await expect(page.getByText(/reactivado/)).toBeVisible();
});
