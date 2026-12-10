import { test, expect, type Page } from '@playwright/test';
import {
  admin, codigoApi, crearEmpleadoPrueba, entrarComo, intentarEntrar, jsonApi, ventanaDe, type EmpleadoPrueba,
} from './ayudantes';
import { guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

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

test('al final: el perfil regresa a solo Gestión', async ({ page }) => {
  await ponerPermisos(page, idPerfil, ['gestion-nueva']);
});
