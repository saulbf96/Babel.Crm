import { test, expect, type Page } from '@playwright/test';
import {
  admin, CAMPANA_PRUEBA, codigoApi, crearEmpleadoPrueba, entrarComo, intentarEntrar, jsonApi, ventanaDe, type EmpleadoPrueba,
} from './ayudantes';
import { consultarBase, guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

// GUARDA: matriz COMPLETA de permisos. Se crea un perfil de prueba y un empleado con ese perfil; para cada permiso
// el perfil se deja SOLO con ese permiso y el empleado entra de nuevo. Se revisa que:
//   a) CON el permiso: la pantalla abre (y su API responde)
//   b) SIN los demás: cada otra API responde 403; y entrar por dirección a una pantalla que no le toca le CIERRA la
//      sesión y lo manda al login con "Tu sesión expiró" (10/12/2026). Como eso lo saca, se prueba UNA pantalla negada
//      por prueba, rotando: entre todas las pruebas se cubren todas las pantallas.
// Además: las reglas de "Dar permisos a otros". La limpieza borra el empleado y los perfiles PRUEBA PLAYWRIGHT….
test.describe.configure({ mode: 'default' });

const PERFIL = 'PRUEBA PLAYWRIGHT MATRIZ';
const PERFIL_DOS = 'PRUEBA PLAYWRIGHT MATRIZ DOS';
// eslint-disable-next-line prefer-const
let { idPerfil, idPerfilDos, empleado } = leerEstado('permisos-matriz', { idPerfil: 0, idPerfilDos: 0, empleado: undefined as unknown as EmpleadoPrueba });

interface Permiso {
  clave: string;
  /** Pantalla (si es opción de menú) y algo que solo se ve si abrió bien. */
  ruta?: string;
  titulo?: string;
  /** Una llamada a la API que exige este permiso. */
  api?: ['GET' | 'POST', string];
  /** Permisos que necesita junto con este para que tenga sentido. */
  junto?: string[];
}

const PERMISOS: Permiso[] = [
  { clave: 'gestion-nueva', ruta: '/gestion/nueva', api: ['POST', '/api/gestion/cuentas/1/gestiones/1/anular'] },
  { clave: 'gestion-negociar' },
  { clave: 'gestion-anular' },
  { clave: 'herramientas-notas', api: ['GET', '/api/nota-rapida'] },
  { clave: 'herramientas-calculadora' },
  { clave: 'empleados', ruta: '/administracion/empleados', titulo: 'Consulta de empleados', api: ['GET', '/api/empleados'] },
  { clave: 'alta-empleados', ruta: '/administracion/alta-empleados', titulo: 'Alta de empleados', api: ['GET', '/api/empleados/altas'] },
  { clave: 'bajas', ruta: '/administracion/bajas', titulo: 'Bajas de personal', api: ['GET', '/api/bajas'] },
  { clave: 'asignar-personal', ruta: '/administracion/asignar-personal', titulo: 'Asignación de cartera', api: ['GET', '/api/carteras/personal'] },
  { clave: 'cambiar-cartera', ruta: '/administracion/cambiar-cartera', titulo: 'Cambio de cartera' },
  { clave: 'promesas', ruta: '/administracion/promesas', titulo: 'Promesas y negociaciones', api: ['GET', '/api/promesas'] },
  { clave: 'campanas', ruta: '/administracion/campanas', titulo: 'Campañas', api: ['GET', '/api/campanas'] },
  { clave: 'configuracion', ruta: '/administracion/configuracion', titulo: 'Configuración', api: ['GET', '/api/configuracion/puestos'] },
  {
    clave: 'configuracion-tipificacion-general', junto: ['configuracion'],
    api: ['GET', '/api/configuracion/tipificacion-general'],
  },
  { clave: 'carga-asignaciones', ruta: '/administracion/carga-asignaciones', titulo: 'Carga de asignaciones', api: ['GET', '/api/cargas'] },
  { clave: 'usuarios', ruta: '/administracion/usuarios', titulo: 'Usuarios', api: ['GET', '/api/usuarios'] },
  { clave: 'administrar-permisos', junto: ['configuracion'] },
];

test.beforeAll(() => limpiarUnaVez('permisos-matriz'));

async function ponerPermisos(page: Page, id: number, permisos: string[]): Promise<void> {
  await entrarComo(page, admin());
  await jsonApi(page, 'PUT', `/api/configuracion/perfiles/${id}/permisos`, { permisos });
}

/** ¿Abrió la pantalla? (Gestión no tiene título fijo: se busca su buscador.) */
async function abrio(p: Page, permiso: Permiso): Promise<boolean> {
  await p.goto(permiso.ruta!);
  await p.waitForLoadState('networkidle');
  if (/\/acceso/.test(p.url())) return false;
  if (permiso.clave === 'gestion-nueva') return p.getByPlaceholder('Buscar por cuenta, nombre o teléfono').isVisible();
  return p.getByRole('heading', { name: permiso.titulo!, level: 1 }).isVisible();
}

/** Revisa todo con el perfil como esté ahora: lo que se espera que tenga (`tiene`) y que TODO lo demás se niegue. */
async function revisar(page: Page, tiene: string[], turno: number): Promise<void> {
  const p = await ventanaDe(page, empleado);
  // Lo que el sistema le dio al entrar
  const sesion = await jsonApi<{ permisos: string[] }>(p, 'GET', '/api/sesion');
  expect([...sesion.permisos].sort()).toEqual([...new Set(['inicio', ...tiene])].sort());

  // Quien no tiene Gestión llega a Inicio; quien sí, a Gestión
  await p.goto('/');
  await expect(p).toHaveURL(tiene.includes('gestion-nueva') ? /gestion\/nueva/ : /\/inicio/);

  // Botones de herramientas (barra de arriba)
  await expect(p.getByRole('button', { name: 'Notas' })).toHaveCount(tiene.includes('herramientas-notas') ? 1 : 0);
  await expect(p.getByRole('button', { name: 'Calculadora' })).toHaveCount(tiene.includes('herramientas-calculadora') ? 1 : 0);

  for (const permiso of PERMISOS) {
    const conEl = tiene.includes(permiso.clave);
    if (permiso.ruta && conEl) expect(await abrio(p, permiso), `${permiso.ruta}: se esperaba que abriera`).toBe(true);
    if (permiso.api) {
      const [metodo, url] = permiso.api;
      const codigo = await codigoApi(p, metodo, url, metodo === 'POST' ? { motivo: 'x' } : undefined);
      // Con permiso puede responder 200, 400 o 404 (datos de prueba), pero NUNCA 403
      if (conEl && (permiso.junto ?? []).every((j) => tiene.includes(j))) expect(codigo, `${url} con permiso`).not.toBe(403);
      if (!conEl) expect(codigo, `${url} sin permiso ${permiso.clave}`).toBe(403);
    }
  }

  // Al final (porque lo saca): una pantalla que NO le toca, por dirección
  const negadas = PERMISOS.filter((x) => x.ruta && !tiene.includes(x.clave));
  const negada = negadas[turno % negadas.length];
  await p.goto(negada.ruta!);
  await expect(p, `${negada.ruta}: se esperaba cerrar sesión e ir al login`).toHaveURL(/\/acceso\?expiro=1/);
  await expect(p.getByText('Tu sesión expiró. Vuelve a iniciar sesión.')).toBeVisible();
  expect(await codigoApi(p, 'GET', '/api/sesion'), 'la sesión debió cerrarse en el servidor').toBe(401);
  await p.context().close();
}

test('prepara: dos perfiles de prueba y un empleado con el primero', async ({ page }) => {
  await entrarComo(page, admin());
  for (const nombre of [PERFIL, PERFIL_DOS]) {
    const lista = await jsonApi<{ idPerfil: number; nombre: string }[]>(page, 'POST', '/api/configuracion/perfiles', {
      idPerfil: null, nombre, descripcion: 'Perfil temporal de las pruebas automáticas', activo: true,
    });
    const id = lista.find((x) => x.nombre.toUpperCase() === nombre)!.idPerfil;
    if (nombre === PERFIL) idPerfil = id; else idPerfilDos = id;
    guardarEstado('permisos-matriz', { idPerfil, idPerfilDos, empleado });
  }
  await jsonApi(page, 'PUT', `/api/configuracion/perfiles/${idPerfil}/permisos`, { permisos: ['gestion-nueva'] });
  empleado = await crearEmpleadoPrueba(page, 'MATRIZ', PERFIL);
  guardarEstado('permisos-matriz', { idPerfil, idPerfilDos, empleado });
});

test('sin ningún permiso: no lo deja entrar y le dice que no tiene perfil de acceso', async ({ page, browser }) => {
  await ponerPermisos(page, idPerfil, []);
  const p = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(p, empleado.usuario, empleado.contrasena);
  await expect(p.getByRole('alert')).toContainText('no tiene un perfil de acceso');
  await expect(p).toHaveURL(/acceso/);
  // Y la API tampoco le responde nada
  expect(await codigoApi(p, 'GET', '/api/sesion')).toBe(401);
  await p.context().close();
});

for (const [turno, permiso] of PERMISOS.entries()) {
  const con = [...(permiso.junto ?? []), permiso.clave];
  test(`solo "${permiso.clave}"${permiso.junto ? ` (+ ${permiso.junto.join(', ')})` : ''}: lo suyo abre, lo demás se niega`, async ({ page }) => {
    await ponerPermisos(page, idPerfil, con);
    await revisar(page, con, turno);
  });
}

test('configuración SIN "tipificación general": no puede leer ni cambiar la lista general', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['configuracion']);
  const p = await ventanaDe(page, empleado);
  expect(await codigoApi(p, 'GET', '/api/configuracion/tipificacion-general')).toBe(403);
  expect(await codigoApi(p, 'PUT', '/api/configuracion/tipificacion-general', {})).toBe(403);
  await p.goto('/administracion/configuracion');
  await p.getByRole('tab', { name: 'Tipificación', exact: true }).click();
  await expect(p.getByRole('button', { name: 'Editar la lista general' })).toHaveCount(0);
  await p.context().close();
});

test('sin "Dar permisos a otros": no puede cambiar los permisos de un perfil', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['configuracion']);
  const p = await ventanaDe(page, empleado);
  expect(await codigoApi(p, 'PUT', `/api/configuracion/perfiles/${idPerfilDos}/permisos`, { permisos: ['configuracion'] }))
    .not.toBe(200);
  await p.context().close();
});

test('con "Dar permisos a otros": da lo que él tiene, pero NO lo que no tiene, y NO cambia sus propios permisos', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['configuracion', 'administrar-permisos']);
  const p = await ventanaDe(page, empleado);
  // Lo que sí tiene: sí lo puede dar
  expect(await codigoApi(p, 'PUT', `/api/configuracion/perfiles/${idPerfilDos}/permisos`, { permisos: ['configuracion'] })).toBe(200);
  // Usuarios no lo tiene: no lo puede dar
  const r = await p.request.put(`/api/configuracion/perfiles/${idPerfilDos}/permisos`, {
    data: { permisos: ['configuracion', 'usuarios'] }, headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false,
  });
  expect(r.status()).not.toBe(200);
  expect(await r.text()).toContain('Usuarios');
  // Sus propios permisos: no
  const propio = await p.request.put(`/api/configuracion/perfiles/${idPerfil}/permisos`, {
    data: { permisos: ['configuracion'] }, headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false,
  });
  expect(propio.status()).not.toBe(200);
  expect(await propio.text()).toContain('propios');
  await p.context().close();
});

test('un empleado con permiso de Usuarios no puede bloquearse a sí mismo', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['usuarios']);
  const p = await ventanaDe(page, empleado);
  const { idEmpleado } = await jsonApi<{ idEmpleado: number }>(p, 'GET', '/api/sesion');
  const usuarios = await jsonApi<{ idUsuario?: number; idEmpleado?: number; usuario: string }[]>(p, 'GET', '/api/usuarios');
  const yo = usuarios.find((u) => u.usuario === empleado.usuario);
  const id = yo?.idUsuario ?? yo?.idEmpleado ?? idEmpleado;
  const r = await p.request.post(`/api/usuarios/${id}/bloquear`, { headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false });
  expect(r.status()).toBe(400);
  expect(await r.text()).toContain('No puedes bloquear tu propio usuario');
  await p.context().close();
});

test('bloquearlo A MANO con la sesión abierta lo saca en segundos; desbloqueado vuelve a entrar', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
  const p = await ventanaDe(page, empleado);
  expect(await codigoApi(p, 'GET', '/api/sesion')).toBe(200);
  const usuarios = await jsonApi<{ idUsuario: number; usuario: string }[]>(page, 'GET', '/api/usuarios');
  const id = usuarios.find((u) => u.usuario === empleado.usuario)!.idUsuario;
  expect(await codigoApi(page, 'POST', `/api/usuarios/${id}/bloquear`)).toBe(204);
  try {
    await expect.poll(() => codigoApi(p, 'GET', '/api/sesion'), { timeout: 20_000 }).toBe(401);
    await p.goto('/gestion/nueva');
    await expect(p.getByText('Tu sesión expiró. Vuelve a iniciar sesión.')).toBeVisible();
  } finally {
    expect(await codigoApi(page, 'POST', `/api/usuarios/${id}/desbloquear`)).toBe(204);
    await p.context().close();
  }
  const otra = await ventanaDe(page, empleado);
  expect(await codigoApi(otra, 'GET', '/api/sesion')).toBe(200);
  await otra.context().close();
});

// ---------------------------------------------------------------- reglas de "quién puede" que no son una pantalla (11/12/2026)
const CRM = { 'X-UnoContact-Crm': '1' };
/** Llama la API y regresa estatus y texto (para revisar el mensaje). */
async function llamar(p: Page, metodo: 'GET' | 'POST', url: string, data?: unknown): Promise<{ estatus: number; texto: string }> {
  const r = await p.request.fetch(url, { method: metodo, data, headers: CRM, failOnStatusCode: false });
  return { estatus: r.status(), texto: await r.text() };
}
const NO_EXISTE = 999_999_999_999; // cuenta/gestión/promesa que no existe: la regla se revisa ANTES de tocar datos
const MOTIVO = 'Prueba Playwright de permisos y autorizaciones';
function hoy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('sin "Negociar": no puede guardar una negociación CON descuento; con el permiso, esa regla ya no lo detiene', async ({ page }) => {
  const promesa = (descuento: number) => ({
    idCuenta: NO_EXISTE, idGestion: null, monto: 100, fechaPromesa: hoy(),
    lugarPago: null, fuenteIngreso: null, razonMora: null, notas: null, idTipoGestion: 0,
    negociacion: { saldo: 1000, porcentajeDescuento: descuento, frecuencia: null, pagos: [{ numero: 1, fecha: hoy(), monto: 100 }] },
  });
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
  let p = await ventanaDe(page, empleado);
  const sin = await llamar(p, 'POST', `/api/gestion/cuentas/${NO_EXISTE}/promesas`, promesa(10));
  expect(sin.estatus).toBe(400);
  expect(sin.texto).toContain('No tienes permiso para negociar');
  // Un plan SIN descuento (por lo que debe) lo puede hacer cualquier gestor: no lo detiene el permiso
  const plan = await llamar(p, 'POST', `/api/gestion/cuentas/${NO_EXISTE}/promesas`, promesa(0));
  expect(plan.texto).not.toContain('permiso para negociar');
  await p.context().close();

  await ponerPermisos(page, idPerfil, ['gestion-nueva', 'gestion-negociar']);
  p = await ventanaDe(page, empleado);
  const con = await llamar(p, 'POST', `/api/gestion/cuentas/${NO_EXISTE}/promesas`, promesa(10));
  expect(con.estatus).not.toBe(403);
  expect(con.texto).not.toContain('permiso para negociar');
  await p.context().close();
});

test('anular: sin el permiso pide autorización, y quien autoriza TAMBIÉN debe tener el permiso', async ({ page }) => {
  const url = `/api/gestion/cuentas/${NO_EXISTE}/gestiones/${NO_EXISTE}/anular`;
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
  let p = await ventanaDe(page, empleado);
  // Sin autorizador: lo pide
  const sinNadie = await llamar(p, 'POST', url, { motivo: MOTIVO });
  expect(sinNadie.texto).toContain('quien autoriza');
  // Autoriza alguien SIN el permiso (él mismo): no vale
  const sinPermiso = await llamar(p, 'POST', url, { motivo: MOTIVO, usuarioAutoriza: empleado.usuario, contrasenaAutoriza: empleado.contrasena });
  expect(sinPermiso.estatus).toBe(400);
  expect(sinPermiso.texto).toContain('Ese usuario no puede autorizar esta acción');
  // Autoriza el administrador (sí lo tiene): pasa la autorización (luego dice que esa gestión no existe)
  const conAdmin = await llamar(p, 'POST', url, { motivo: MOTIVO, usuarioAutoriza: admin().usuario, contrasenaAutoriza: admin().contrasena });
  expect(conAdmin.texto).not.toContain('no puede autorizar');
  expect(conAdmin.texto).not.toContain('quien autoriza');
  await p.context().close();

  // CON el permiso: ya no pide autorización
  await ponerPermisos(page, idPerfil, ['gestion-nueva', 'gestion-anular']);
  p = await ventanaDe(page, empleado);
  const conPermiso = await llamar(p, 'POST', url, { motivo: MOTIVO });
  expect(conPermiso.estatus).not.toBe(403);
  expect(conPermiso.texto).not.toContain('quien autoriza');
  await p.context().close();
});

test('cancelar promesa en Gestión: sin "Promesas" pide autorización de alguien que SÍ tenga "Promesas"', async ({ page }) => {
  const url = `/api/gestion/cuentas/${NO_EXISTE}/promesas/${NO_EXISTE}/cancelar`;
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
  let p = await ventanaDe(page, empleado);
  const sinPermiso = await llamar(p, 'POST', url, { motivo: MOTIVO, usuarioAutoriza: empleado.usuario, contrasenaAutoriza: empleado.contrasena });
  expect(sinPermiso.estatus).toBe(400);
  expect(sinPermiso.texto).toContain('Ese usuario no puede autorizar esta acción');
  const conAdmin = await llamar(p, 'POST', url, { motivo: MOTIVO, usuarioAutoriza: admin().usuario, contrasenaAutoriza: admin().contrasena });
  expect(conAdmin.texto).not.toContain('no puede autorizar');
  await p.context().close();

  await ponerPermisos(page, idPerfil, ['gestion-nueva', 'promesas']);
  p = await ventanaDe(page, empleado);
  const conPermiso = await llamar(p, 'POST', url, { motivo: MOTIVO });
  expect(conPermiso.estatus).not.toBe(403);
  expect(conPermiso.texto).not.toContain('quien autoriza');
  await p.context().close();
});

test('alta de empleados: no puede dar de alta a alguien con un perfil que tiene MÁS permisos que él', async ({ page }) => {
  await ponerPermisos(page, idPerfilDos, ['usuarios']); // un permiso que el empleado NO tiene
  await ponerPermisos(page, idPerfil, ['alta-empleados']);
  const p = await ventanaDe(page, empleado);
  const cat = await jsonApi<{ puestos: { idPuesto: number }[]; sexos: { idSexo: number }[] }>(p, 'GET', '/api/catalogos');
  const r = await llamar(p, 'POST', '/api/empleados', {
    idPuesto: cat.puestos[0].idPuesto, idSexo: cat.sexos[0].idSexo, horaEntrada: null, horaSalida: null,
    nombre: 'PLAYWRIGHT', paterno: 'MASPERMISOS', materno: 'PRUEBA', confirmarHomonimo: true, aplicaHorario: false,
    idPerfil: idPerfilDos,
  });
  expect(r.estatus).toBe(400);
  expect(r.texto).toContain('No puedes dar un perfil con permisos que tú no tienes');
  await p.context().close();
  // Y no quedó dado de alta
  expect(consultarBase("SELECT COUNT(*) FROM personal.Empleado WHERE Paterno = 'MASPERMISOS'")[0][0]).toBe('0');
});

test('sin "Cambio de cartera": solo ve SUS campañas (no las de todos); el administrador sí ve todas', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['carga-asignaciones']);
  const p = await ventanaDe(page, empleado);
  const suyas = (await jsonApi<{ carteras: { idCartera: number; nombre: string }[] }>(p, 'GET', '/api/catalogos')).carteras;
  expect(suyas, `solo la suya (${CAMPANA_PRUEBA})`).toHaveLength(1);
  // Una carga de OTRA campaña no la puede abrir
  const otra = consultarBase(
    `SELECT TOP 1 c.IdCarga FROM cargas.Carga c WHERE c.IdCampana NOT IN (${suyas.map((x) => x.idCartera).join(',')}) ORDER BY c.IdCarga DESC`);
  if (otra.length > 0) {
    const r = await llamar(p, 'GET', `/api/cargas/${otra[0][0]}`);
    expect(r.estatus, 'una carga de otra campaña').not.toBe(200);
    expect(r.texto).toContain('campaña válida');
  }
  await p.context().close();
  const todas = (await jsonApi<{ carteras: unknown[] }>(page, 'GET', '/api/catalogos')).carteras;
  expect(todas.length, 'ADMIN (con Cambio de cartera) ve más campañas').toBeGreaterThan(1);
});

test('al final: el perfil regresa a solo Gestión', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
});
