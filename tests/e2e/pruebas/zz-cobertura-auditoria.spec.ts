import { expect, test } from '@playwright/test';
import { consultarBase } from './limpieza';

// COBERTURA TOTAL (10/12/2026, "que no se escape nada del portal"). Corre AL FINAL de la corrida completa
// (el nombre empieza con zz y se corre un archivo a la vez, en orden). Usa la propia auditoría como testigo:
//  A) cada una de las 56 acciones del portal que cambian algo se hizo al menos una vez CON ÉXITO en la corrida;
//  B) cada acción que se hizo con éxito dejó su registro de QUÉ cambió (trigger) o del evento de sesión,
//     a nombre del MISMO usuario que la hizo (no "SISTEMA" ni "DIRECTO").
// Si falla, el mensaje dice exactamente qué acción falta o cuál no dejó registro.
// Solo en la corrida completa: correr-todo.ps1 pone E2E_INICIO_CORRIDA (hora del servidor al empezar).
const inicio = process.env.E2E_INICIO_CORRIDA ?? '';
test.skip(!inicio || !/^UNO_CRM_ENSAYO/.test(process.env.E2E_SQL_BASE ?? ''), 'Solo en la corrida completa (correr-todo.ps1 sin -Solo).');

/** Las 56 acciones (método + ruta, los números como {n}). Si se agrega una en el servidor, va aquí. */
const ACCIONES: Array<[string, string]> = [
  ['Entrar al sistema', 'POST /api/acceso/iniciar'],
  ['Cambiar su contraseña', 'POST /api/acceso/cambiar-contrasena'],
  ['Cerrar sesión', 'POST /api/acceso/cerrar'],
  ['Cambiar de campaña', 'POST /api/sesion/cartera'],
  ['Anular una gestión', 'POST /api/gestion/cuentas/{n}/gestiones/{n}/anular'],
  ['Cancelar promesa desde Gestión', 'POST /api/gestion/cuentas/{n}/promesas/{n}/cancelar'],
  ['Dar de baja a un empleado', 'POST /api/bajas/{n}'],
  ['Reactivar a un empleado', 'POST /api/bajas/{n}/reactivar'],
  ['Crear campaña', 'POST /api/campanas'],
  ['Editar campaña', 'PUT /api/campanas/{n}'],
  ['Guardar layout', 'PUT /api/campanas/{n}/layout'],
  ['Leer layout desde archivo', 'POST /api/campanas/analizar-archivo'],
  ['Carga: revisar archivo', 'POST /api/cargas/preparar'],
  ['Carga: aplicar', 'POST /api/cargas/{n}/aplicar'],
  ['Carga: cancelar', 'POST /api/cargas/{n}/cancelar'],
  ['Asignación de cartera', 'POST /api/carteras/{n}/asignar'],
  ['Moverlo a mi campaña (Alta de empleados)', 'POST /api/carteras/traer/{n}'],
  ['Programar receso', 'POST /api/configuracion/recesos-programados'],
  ['Eliminar receso programado', 'DELETE /api/configuracion/recesos-programados/{n}'],
  ['Terminar receso programado', 'POST /api/configuracion/recesos-programados/{n}/terminar'],
  ['Crear o editar puesto', 'POST /api/configuracion/puestos'],
  ['Eliminar puesto', 'DELETE /api/configuracion/puestos/{n}'],
  ['Crear o editar perfil', 'POST /api/configuracion/perfiles'],
  ['Cambiar permisos de un perfil', 'PUT /api/configuracion/perfiles/{n}/permisos'],
  ['Eliminar perfil', 'DELETE /api/configuracion/perfiles/{n}'],
  ['Guardar tipificación de la campaña', 'PUT /api/configuracion/campanas/{n}/tipificacion'],
  ['Tipificación: usar lista propia', 'POST /api/configuracion/campanas/{n}/tipificacion/propia'],
  ['Tipificación: volver a la general', 'DELETE /api/configuracion/campanas/{n}/tipificacion/propia'],
  ['Guardar tipificación general', 'PUT /api/configuracion/tipificacion-general'],
  ['Lista: usar lista propia', 'POST /api/configuracion/listas/[A-Z_]+/{n}'],
  ['Lista: volver a la general', 'DELETE /api/configuracion/listas/[A-Z_]+/{n}'],
  ['Minutos de inactividad', 'PUT /api/configuracion/inactividad/{n}'],
  ['Crear o editar opción de lista', 'POST /api/configuracion/opciones'],
  ['Eliminar opción de lista', 'DELETE /api/configuracion/opciones/[A-Z_]+/{n}'],
  ['Crear o editar tipo de receso', 'POST /api/configuracion/tipos-receso'],
  ['Eliminar tipo de receso', 'DELETE /api/configuracion/tipos-receso/{n}'],
  ['Alta de empleado', 'POST /api/empleados'],
  ['Darle acceso a otra campaña', 'POST /api/empleados/{n}/acceso-cartera'],
  ['Editar empleado', 'PUT /api/empleados/{n}'],
  ['Abrir cuenta (presencia)', 'POST /api/gestion/cuentas/{n}/presencia'],
  ['Cerrar cuenta (presencia)', 'DELETE /api/gestion/cuentas/{n}/presencia'],
  ['Agregar teléfono', 'POST /api/gestion/cuentas/{n}/telefonos'],
  ['Editar teléfono', 'PUT /api/gestion/cuentas/{n}/telefonos/{n}'],
  ['Guardar gestión', 'POST /api/gestion/cuentas/{n}/gestiones'],
  ['Registrar promesa', 'POST /api/gestion/cuentas/{n}/promesas'],
  ['Tomar receso', 'POST /api/herramientas/recesos'],
  ['Regresar del receso', 'POST /api/herramientas/recesos/{n}/fin'],
  ['Agendar llamada', 'POST /api/herramientas/agenda'],
  ['Domicilio y correo', 'PUT /api/herramientas/demograficos/{n}'],
  ['Nota rápida', 'PUT /api/nota-rapida'],
  ['Cancelar promesa (administración)', 'POST /api/promesas/{n}/cancelar'],
  ['Cancelar negociación (administración)', 'POST /api/promesas/negociacion/{n}/cancelar'],
  ['Entrar al receso programado', 'POST /api/receso-programado/{n}'],
  ['Desbloquear usuario', 'POST /api/usuarios/{n}/desbloquear'],
  ['Bloquear usuario', 'POST /api/usuarios/{n}/bloquear'],
  ['Restablecer contraseña', 'POST /api/usuarios/{n}/restablecer'],
];

/** Acciones que no cambian tablas (solo leen): no se les pide registro de cambio. */
const SOLO_LEEN = new Set(['POST /api/campanas/analizar-archivo']);

/**
 * Acciones que a veces responden bien SIN cambiar nada, a propósito: el alta de empleado de una persona que ya existe
 * contesta 200 con "ya está registrada" y no da de alta (personal-completo). A estas se les pide que AL MENOS UNA vez
 * hayan dejado registro, no todas (11/12/2026).
 */
const A_VECES_SIN_CAMBIO = new Set(['POST /api/empleados']);

/** "POST /api/x/{n}" → regex: {n} literal; [A-Z_]+ (el tipo de lista) se deja como patrón. */
const patron = (accion: string) =>
  new RegExp('^' + accion.split('{n}').map((t) => t.replace(/[.*?^$()|\\]/g, '\\$&')).join('\\{n\\}') + '$');

/** Acciones (texto como quedó en la auditoría) que se hicieron con éxito en esta corrida. */
function accionesOk(): string[] {
  return consultarBase(`SELECT DISTINCT Accion FROM auditoria.Movimiento
    WHERE Origen = 'API' AND Resultado = 'OK' AND Metodo <> 'GET' AND FechaRegistro >= '${inicio}'`).map((f) => f[0]);
}

test('A. las 56 acciones del portal se probaron (cada una al menos una vez, con éxito)', () => {
  expect(ACCIONES.length).toBe(56);
  const hechas = accionesOk();
  const faltan = ACCIONES.filter(([, a]) => !hechas.some((h) => patron(a).test(h))).map(([n, a]) => `${n}  (${a})`);
  expect(faltan, `Acciones que NINGUNA prueba hizo con éxito:\n${faltan.join('\n')}`).toEqual([]);
});

test('B. cada acción hecha dejó registro de lo que cambió, a nombre de quien la hizo', () => {
  // Por cada petición con éxito: ¿hay en su ventana de tiempo un cambio registrado por trigger (Origen BASE) o un
  // evento de sesión, del MISMO usuario? Se agrupa por acción para que el mensaje sea corto.
  const sinRegistro = consultarBase(`
    SELECT p.Accion, COUNT(*) AS Veces, MIN(p.Usuario),
           (SELECT COUNT(*) FROM auditoria.Movimiento t WHERE t.Origen = 'API' AND t.Resultado = 'OK'
              AND t.Accion = p.Accion AND t.FechaRegistro >= '${inicio}') AS Total
    FROM auditoria.Movimiento p
    WHERE p.Origen = 'API' AND p.Resultado = 'OK' AND p.Metodo <> 'GET' AND p.FechaRegistro >= '${inicio}'
      AND p.Usuario NOT IN ('(sin sesión)')
      AND NOT EXISTS (SELECT 1 FROM auditoria.Movimiento m
                      WHERE m.Origen = 'BASE' AND m.Usuario = p.Usuario
                        AND m.FechaRegistro BETWEEN DATEADD(SECOND, -(ISNULL(p.DuracionMs, 0) / 1000 + 2), p.FechaRegistro)
                                                AND DATEADD(SECOND, 1, p.FechaRegistro))
      AND NOT EXISTS (SELECT 1 FROM auditoria.Sesion s
                      WHERE s.Usuario = p.Usuario
                        AND s.FechaRegistro BETWEEN DATEADD(SECOND, -(ISNULL(p.DuracionMs, 0) / 1000 + 2), p.FechaRegistro)
                                                AND DATEADD(SECOND, 1, p.FechaRegistro))
    GROUP BY p.Accion`)
    .filter(([accion, veces, , total]) => !SOLO_LEEN.has(accion) && !(A_VECES_SIN_CAMBIO.has(accion) && Number(veces) < Number(total)))
    .map(([accion, veces, usuario]) => `${accion}: ${veces} vez/veces sin registro (p. ej. ${usuario})`);
  expect(sinRegistro, `Acciones con éxito que NO dejaron registro de qué cambió:\n${sinRegistro.join('\n')}`).toEqual([]);
});

test('C. ningún cambio hecho por el portal quedó sin usuario (SISTEMA o vacío)', () => {
  // Los cambios con Origen BASE vienen de la aplicación: siempre deben tener al usuario real. Las cargas en segundo
  // plano quedan a nombre de quien las inició. Los intentos de entrar sin sesión dicen "(sin sesión)" (correcto).
  const anonimos = consultarBase(`SELECT Entidad, COUNT(*) FROM auditoria.Movimiento
    WHERE Origen = 'BASE' AND FechaRegistro >= '${inicio}' AND (Usuario IS NULL OR Usuario IN ('', 'SISTEMA'))
    GROUP BY Entidad`).map(([e, n]) => `${e}: ${n}`);
  expect(anonimos, `Cambios sin usuario:\n${anonimos.join('\n')}`).toEqual([]);
});

test('D. los cambios de la corrida traen IP y equipo de quien los hizo', () => {
  const sinIp = consultarBase(`SELECT COUNT(*) FROM auditoria.Movimiento
    WHERE Origen = 'BASE' AND FechaRegistro >= '${inicio}' AND Usuario <> 'SISTEMA' AND (Ip IS NULL OR Equipo IS NULL)`)[0][0];
  expect(Number(sinIp)).toBe(0);
});
