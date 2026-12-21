import { test, expect, type Page } from './base';
import { admin, CABECERA_CRM, CUENTA_PRUEBA, entrarComo, entrarComoAdminEnCampanaPrueba, gestor, jsonApi } from './ayudantes';

// BARRIDO DE LA API (14/12/2026). No guarda nada: solo consulta, y lo que modifica se manda con ids que NO existen
// o con datos rotos, para revisar que el servidor responde con un error entendible (4xx) y NUNCA truena (500).
// Cubre TODAS las direcciones de los controladores (si se agrega una, agregarla aquí).

const NO_EXISTE = 999999999;

/** Busca el primer valor de `campo` en cualquier parte de una respuesta JSON. */
function buscar(obj: unknown, ...campos: string[]): unknown {
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const v = buscar(x, ...campos);
      if (v !== undefined) return v;
    }
  } else if (obj && typeof obj === 'object') {
    const o = obj as Record<string, unknown>;
    for (const c of campos) if (o[c] !== undefined && o[c] !== null) return o[c];
    for (const v of Object.values(o)) {
      const r = buscar(v, ...campos);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

interface Ids { cartera: number; cuenta?: number; empleado?: number; perfil?: number; carga?: number; programado?: number }

/** Ids reales de la base de las pruebas (de la sesión del administrador). */
async function idsReales(page: Page): Promise<Ids> {
  const sesion = await jsonApi<{ idCartera: number }>(page, 'GET', '/api/sesion');
  const n = (v: unknown) => (typeof v === 'number' ? v : undefined);
  return {
    cartera: sesion.idCartera,
    cuenta: n(buscar(await jsonApi(page, 'GET', `/api/gestion/cuentas?texto=${encodeURIComponent(CUENTA_PRUEBA)}`), 'idCuenta')),
    empleado: n(buscar(await jsonApi(page, 'GET', '/api/empleados'), 'idEmpleado')),
    perfil: n(buscar(await jsonApi(page, 'GET', '/api/configuracion/perfiles'), 'idPerfil')),
    carga: n(buscar(await jsonApi(page, 'GET', '/api/cargas'), 'idCarga')),
    programado: n(buscar(await jsonApi(page, 'GET', '/api/configuracion/recesos-programados'), 'idProgramado', 'idRecesoProgramado')),
  };
}

const LISTAS = ['LUGAR_PAGO', 'RAZON_MORA', 'FUENTE_INGRESO'];

/** TODAS las consultas (GET) de la API, con ids reales. */
function consultas(i: Ids): string[] {
  const c = i.cartera;
  const r = [
    '/api/sesion', '/api/sesion/horario', '/api/catalogos', '/api/permisos/catalogo', '/api/permisos/perfiles',
    '/api/bajas', '/api/bajas/causas', '/api/campanas', `/api/campanas/${c}/layout`, `/api/campanas/${c}/layout/versiones`,
    '/api/cargas/procesos', '/api/cargas', '/api/carteras', '/api/carteras/personal', '/api/carteras/destinos',
    '/api/configuracion/recesos-programados', '/api/configuracion/puestos', '/api/configuracion/perfiles',
    `/api/configuracion/campanas/${c}/tipificacion`, '/api/configuracion/tipificacion-general', `/api/configuracion/inactividad/${c}`,
    '/api/configuracion/calificaciones-telefono', `/api/configuracion/tipos-receso?idCartera=${c}`,
    ...LISTAS.map((t) => `/api/configuracion/listas/${t}/${c}`), ...LISTAS.map((t) => `/api/configuracion/opciones/${t}?idCartera=${c}`),
    '/api/empleados', '/api/empleados/altas', '/api/gestion/tipos', '/api/gestion/reglas', '/api/gestion/opciones',
    '/api/gestion/productividad', `/api/gestion/cuentas?texto=${encodeURIComponent(CUENTA_PRUEBA)}`,
    '/api/herramientas/recesos', '/api/herramientas/tipos-receso', '/api/nota-rapida', '/api/promesas',
    '/api/receso-programado', '/api/usuarios',
  ];
  if (i.perfil) r.push(`/api/permisos/perfil/${i.perfil}`);
  if (i.empleado) r.push(`/api/empleados/${i.empleado}/permisos`, `/api/empleados/${i.empleado}/campanas`);
  if (i.carga) r.push(`/api/cargas/${i.carga}`, `/api/cargas/${i.carga}/avisos`);
  if (i.programado) r.push(`/api/configuracion/recesos-programados/${i.programado}/personas`);
  if (i.cuenta) {
    const k = i.cuenta;
    r.push(`/api/gestion/cuentas/${k}`, `/api/gestion/cuentas/${k}/telefonos`, `/api/gestion/cuentas/${k}/datos-campana`,
      `/api/gestion/cuentas/${k}/gestiones`, `/api/gestion/cuentas/${k}/promesas`, `/api/gestion/cuentas/${k}/pagos-reportados`,
      `/api/gestion/cuentas/${k}/demograficos`, `/api/herramientas/agenda/${k}`, `/api/herramientas/negociaciones/${k}`);
  }
  return r;
}

/** TODO lo que modifica, con ids que NO existen (no puede tocar nada real). Sin /api/acceso (cuenta intentos de login). */
const X = NO_EXISTE;
const MODIFICAN: [string, string][] = [
  ['POST', `/api/gestion/cuentas/${X}/gestiones/${X}/anular`], ['POST', `/api/bajas/${X}`], ['POST', `/api/bajas/${X}/reactivar`],
  ['PUT', `/api/campanas/${X}`], ['PUT', `/api/campanas/${X}/layout`], ['POST', `/api/gestion/cuentas/${X}/promesas/${X}/cancelar`],
  ['POST', `/api/cargas/${X}/aplicar`], ['POST', `/api/cargas/${X}/cancelar`], ['POST', `/api/carteras/${X}/asignar`],
  ['POST', `/api/carteras/traer/${X}`], ['DELETE', `/api/configuracion/recesos-programados/${X}`],
  ['POST', `/api/configuracion/recesos-programados/${X}/terminar`], ['DELETE', `/api/configuracion/puestos/${X}`],
  ['PUT', `/api/configuracion/perfiles/${X}/permisos`], ['DELETE', `/api/configuracion/perfiles/${X}`],
  ['PUT', `/api/configuracion/campanas/${X}/tipificacion`], ['POST', `/api/configuracion/campanas/${X}/tipificacion/propia`],
  ['DELETE', `/api/configuracion/campanas/${X}/tipificacion/propia`], ['POST', `/api/configuracion/listas/RAZON_MORA/${X}`],
  ['DELETE', `/api/configuracion/listas/RAZON_MORA/${X}`], ['PUT', `/api/configuracion/inactividad/${X}`],
  ['DELETE', `/api/configuracion/opciones/RAZON_MORA/${X}`], ['DELETE', `/api/configuracion/tipos-receso/${X}`],
  ['POST', `/api/empleados/${X}/acceso-cartera`], ['PUT', `/api/empleados/${X}`], ['POST', `/api/gestion/cuentas/${X}/presencia`],
  ['DELETE', `/api/gestion/cuentas/${X}/presencia`], ['POST', `/api/gestion/cuentas/${X}/telefonos`],
  ['PUT', `/api/gestion/cuentas/${X}/telefonos/${X}`], ['POST', `/api/gestion/cuentas/${X}/gestiones`],
  ['POST', `/api/gestion/cuentas/${X}/promesas`], ['POST', `/api/herramientas/recesos/${X}/fin`],
  ['PUT', `/api/herramientas/demograficos/${X}`], ['POST', `/api/promesas/${X}/cancelar`],
  ['POST', `/api/promesas/negociacion/${X}/cancelar`], ['POST', `/api/receso-programado/${X}`],
  ['POST', `/api/usuarios/${X}/desbloquear`], ['POST', `/api/usuarios/${X}/bloquear`], ['POST', `/api/usuarios/${X}/restablecer`],
];

/** Se pueden repetir sin efecto (dejar una cuenta que no se tenía abierta = nada que hacer): 204 es correcto. */
const SIN_EFECTO = new Set([`DELETE /api/gestion/cuentas/${X}/presencia`]);

/** Lo que crea algo nuevo (sin id): solo se le manda JSON roto, que el servidor rechaza antes de hacer nada. */
const CREAN: [string, string][] = [
  ['POST', '/api/campanas'], ['POST', '/api/configuracion/recesos-programados'], ['POST', '/api/configuracion/puestos'],
  ['POST', '/api/configuracion/perfiles'], ['POST', '/api/configuracion/opciones'], ['POST', '/api/configuracion/tipos-receso'],
  ['POST', '/api/empleados'], ['POST', '/api/herramientas/agenda'], ['PUT', '/api/configuracion/tipificacion-general'],
  ['PUT', '/api/nota-rapida'], ['POST', '/api/sesion/cartera'], ['POST', '/api/herramientas/recesos'],
];

async function codigo(page: Page, metodo: string, url: string, cuerpo?: string | object): Promise<number> {
  const r = await page.request.fetch(url, {
    method: metodo, headers: { ...CABECERA_CRM, 'Content-Type': 'application/json' },
    data: cuerpo, failOnStatusCode: false,
  });
  return r.status();
}

test('Administrador: TODAS las consultas de la API responden bien (200), ninguna truena', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  const ids = await idsReales(page);
  expect(ids.cuenta, `No se encontró la cuenta de prueba ${CUENTA_PRUEBA}`).toBeTruthy();
  for (const url of consultas(ids)) {
    const c = await codigo(page, 'GET', url);
    // 204 = no hay nada que regresar (p. ej. campaña sin layout todavía): también está bien.
    expect.soft([200, 204], `GET ${url} respondió ${c}`).toContain(c);
  }
});

test('Gestor: cada consulta responde 200 o 403 (sin permiso), nunca 500 ni sesión rota', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  const ids = await idsReales(page);
  await entrarComo(page, gestor());
  for (const url of consultas(ids)) {
    const c = await codigo(page, 'GET', url);
    expect.soft([200, 204, 403], `GET ${url} respondió ${c} al gestor`).toContain(c);
  }
  // Las de Gestión sí son suyas
  for (const url of ['/api/gestion/tipos', '/api/gestion/productividad', '/api/herramientas/recesos', '/api/nota-rapida']) {
    expect.soft(await codigo(page, 'GET', url), `GET ${url} (gestor)`).toBe(200);
  }
});

test('ids que no existen en las consultas: respuesta entendible (4xx o vacío), nunca 500', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  const falsos: Ids = { cartera: NO_EXISTE, cuenta: NO_EXISTE, empleado: NO_EXISTE, perfil: NO_EXISTE, carga: NO_EXISTE, programado: NO_EXISTE };
  for (const url of consultas(falsos).filter((u) => u.includes(String(NO_EXISTE)))) {
    expect.soft(await codigo(page, 'GET', url), `GET ${url}`).toBeLessThan(500);
  }
  // Ids que ni son número: la dirección no existe (404), no truena
  for (const url of ['/api/campanas/abc/layout', '/api/gestion/cuentas/xyz', '/api/empleados/-/permisos']) {
    expect.soft(await codigo(page, 'GET', url), `GET ${url}`).toBeLessThan(500);
  }
});

test('lo que modifica, con ids que no existen y cuerpo vacío: se rechaza (4xx), nunca 500 ni "éxito"', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  for (const [metodo, url] of MODIFICAN) {
    const c = await codigo(page, metodo, url, {});
    if (!SIN_EFECTO.has(`${metodo} ${url}`)) expect.soft(c, `${metodo} ${url} con {} respondió ${c}`).toBeGreaterThanOrEqual(400);
    expect.soft(c, `${metodo} ${url} con {} TRONÓ (${c})`).toBeLessThan(500);
  }
});

test('JSON roto o de tipo equivocado en TODO lo que modifica: 400, nunca 500', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  for (const [metodo, url] of [...MODIFICAN, ...CREAN]) {
    const roto = await codigo(page, metodo, url, '{ esto no es json');
    if (!SIN_EFECTO.has(`${metodo} ${url}`)) expect.soft(roto, `${metodo} ${url} con JSON roto respondió ${roto}`).toBeGreaterThanOrEqual(400);
    expect.soft(roto, `${metodo} ${url} con JSON roto TRONÓ (${roto})`).toBeLessThan(500);
    const lista = await codigo(page, metodo, url, '[1,2,3]');
    expect.soft(lista, `${metodo} ${url} con una lista en vez de objeto TRONÓ (${lista})`).toBeLessThan(500);
  }
  // Sigue con su sesión (nada de lo anterior la rompió)
  expect(await codigo(page, 'GET', '/api/sesion')).toBe(200);
});

test('textos enormes y caracteres raros en las búsquedas no truenan', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  for (const texto of ['A'.repeat(5000), "' OR 1=1 --", '%_[]^', 'ñÑáéíóúü', '😀', '<script>x</script>', '   ']) {
    const url = `/api/gestion/cuentas?texto=${encodeURIComponent(texto)}`;
    const c = await codigo(page, 'GET', url);
    expect.soft(c, `buscar "${texto.slice(0, 20)}" respondió ${c}`).toBeLessThan(500);
  }
  expect(await codigo(page, 'GET', `/api/gestion/cuentas?texto=${encodeURIComponent("' OR 1=1 --")}`)).toBeLessThan(500);
});

test('sin sesión, TODA la API (consultas y lo que modifica) responde 401', async ({ page, playwright, baseURL }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  const ids = await idsReales(page);
  const sinSesion = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  for (const url of consultas(ids).filter((u) => u !== '/api/sesion')) {
    const r = await sinSesion.get(url);
    expect.soft(r.status(), `GET ${url} sin sesión`).toBe(401);
  }
  for (const [metodo, url] of [...MODIFICAN, ...CREAN]) {
    const r = await sinSesion.fetch(url, { method: metodo, data: {}, headers: CABECERA_CRM });
    expect.soft(r.status(), `${metodo} ${url} sin sesión`).toBe(401);
  }
  await sinSesion.dispose();
});

test('con sesión pero SIN el encabezado anti-CSRF, nada de lo que modifica pasa', async ({ page }) => {
  await entrarComo(page, admin());
  for (const [metodo, url] of MODIFICAN) {
    const r = await page.request.fetch(url, { method: metodo, data: {}, failOnStatusCode: false });
    expect.soft(r.status(), `${metodo} ${url} sin encabezado`).toBe(400);
  }
});
