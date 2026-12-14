import { expect, test } from '@playwright/test';
import {
  abrirCuenta, admin, cerrarSesion, comentarioPrueba, entrar, gestor, guardarSinContacto, intentarEntrar,
} from './ayudantes';
import { consultarBase, limpiarDatosDePrueba } from './limpieza';

// AUDITORÍA TOTAL (fase 2, 10/12/2026): "que no se escape nada".
//  - Toda tabla tiene FECHA_REGISTRO_SISTEMA (hora del SERVIDOR) y su trigger de auditoría; nadie la cambia.
//  - auditoria.Sesion: entradas, salidas, intentos fallidos, sacado por entrar en otra PC...
//  - auditoria.Movimiento: cada alta/cambio/baja (con quién, IP, equipo) y cada petición a la API.
//  - Gestión: inicio REAL (cuando abrió la cuenta) y duración medida por el servidor.
// Solo contra la base nueva (UNO_CRM_ENSAYO*), que es la que tiene la auditoría.
test.skip(!/^UNO_CRM_ENSAYO/.test(process.env.E2E_SQL_BASE ?? ''), 'Solo contra la base nueva ($env:E2E_SQL_BASE = "UNO_CRM_ENSAYO2").');

/** Hora del servidor de base de datos (para buscar solo lo que pasó en esta prueba). */
const ahoraServidor = () => consultarBase("SELECT CONVERT(varchar(19), DATEADD(SECOND, -1, SYSDATETIME()), 120)")[0][0];

/** Eventos de sesión de un usuario desde una hora. */
const eventosSesion = (usuario: string, desde: string) =>
  consultarBase(`SELECT Evento, ISNULL(Ip,''), ISNULL(Detalle,'') FROM auditoria.Sesion
                 WHERE Usuario = '${usuario}' AND FechaRegistro >= '${desde}' ORDER BY IdEvento`);

/** Espera (el registro de la API se escribe al terminar la respuesta) a que la consulta traiga algo. */
async function esperarFilas(consulta: () => string[][]): Promise<string[][]> {
  let filas: string[][] = [];
  await expect.poll(() => (filas = consulta()).length, { timeout: 10_000 }).toBeGreaterThan(0);
  return filas;
}

test.describe.configure({ mode: 'serial' });

test('1. todas las tablas tienen FECHA_REGISTRO_SISTEMA y su trigger de auditoría', () => {
  const sinColumna = consultarBase(`SELECT SCHEMA_NAME(t.schema_id) + '.' + t.name FROM sys.tables t
    WHERE SCHEMA_NAME(t.schema_id) <> 'traspaso' AND COL_LENGTH(SCHEMA_NAME(t.schema_id) + '.' + t.name, 'FECHA_REGISTRO_SISTEMA') IS NULL`);
  expect(sinColumna, 'tablas sin FECHA_REGISTRO_SISTEMA').toEqual([]);
  const sinTrigger = consultarBase(`SELECT SCHEMA_NAME(t.schema_id) + '.' + t.name FROM sys.tables t
    WHERE SCHEMA_NAME(t.schema_id) NOT IN ('auditoria', 'traspaso')
      AND NOT EXISTS (SELECT 1 FROM sys.triggers r WHERE r.parent_id = t.object_id AND r.name LIKE 'TR[_]%[_]Auditoria' AND r.is_disabled = 0)`);
  expect(sinTrigger, 'tablas sin trigger de auditoría').toEqual([]);
});

test('2. nadie puede cambiar FECHA_REGISTRO_SISTEMA ni borrar la auditoría', () => {
  const intento = (sql: string) => {
    try {
      consultarBase(`BEGIN TRAN; ${sql}; ROLLBACK;`);
      return 'pasó';
    } catch {
      return 'bloqueado';
    }
  };
  expect(intento('UPDATE TOP (1) personal.Empleado SET FECHA_REGISTRO_SISTEMA = \'2000-01-01\'')).toBe('bloqueado');
  expect(intento('DELETE TOP (1) FROM auditoria.Movimiento')).toBe('bloqueado');
  expect(intento('DELETE TOP (1) FROM auditoria.Sesion')).toBe('bloqueado');
});

test('3. intentos fallidos quedan registrados: contraseña mal y usuario que no existe', async ({ page }) => {
  const desde = ahoraServidor();
  const fantasma = `NOEXISTE${Date.now() % 100000}`;
  await intentarEntrar(page, fantasma, 'loquesea');
  await intentarEntrar(page, admin().usuario, 'contraseña-equivocada');
  // Entrar bien después: el contador de intentos vuelve a cero (no se bloquea al administrador).
  await intentarEntrar(page, admin().usuario, admin().contrasena);
  await expect(page).not.toHaveURL(/\/acceso/);

  expect((await esperarFilas(() => eventosSesion(fantasma, desde))).map((f) => f[0])).toContain('USUARIO_NO_EXISTE');
  const delAdmin = (await esperarFilas(() => eventosSesion(admin().usuario.toUpperCase(), desde))).map((f) => f[0]);
  expect(delAdmin).toContain('CONTRASENA_MAL');
  expect(delAdmin).toContain('ENTRO');
  await cerrarSesion(page);
  await expect.poll(() => eventosSesion(admin().usuario.toUpperCase(), desde).map((f) => f[0])).toContain('SALIO');
});

test('4. si entra en otra computadora, la sesión anterior queda como SACADO_OTRA_PC', async ({ browser }) => {
  const desde = ahoraServidor();
  const pc1 = await browser.newPage();
  const pc2 = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  await intentarEntrar(pc1, admin().usuario, admin().contrasena);
  await expect(pc1).not.toHaveURL(/\/acceso/);
  await intentarEntrar(pc2, admin().usuario, admin().contrasena);
  await expect(pc2).not.toHaveURL(/\/acceso/);
  const eventos = await esperarFilas(() => eventosSesion(admin().usuario.toUpperCase(), desde).filter((f) => f[0] === 'SACADO_OTRA_PC'));
  expect(eventos[0][2]).toContain('Entró de nuevo desde');
  expect(eventos[0][2]).toContain('la sesión anterior seguía abierta');
  await cerrarSesion(pc2);
  await pc1.close();
  await pc2.close();
});

test('5. guardar una gestión deja: alta en la auditoría (quién/IP), petición de la API y duración real', async ({ page }) => {
  limpiarDatosDePrueba();
  await entrar(page);
  const desde = ahoraServidor();
  await abrirCuenta(page);
  await page.waitForTimeout(3000); // que pase tiempo con la cuenta abierta
  await guardarSinContacto(page, comentarioPrueba('auditoría')); // el comentario solo aparece tras elegir teléfono y resultado
  const usuario = gestor().usuario.toUpperCase();

  // Alta de la gestión por el trigger (Origen BASE; el SP deja aparte su propio renglón sin IP), a nombre del gestor (no del login de la aplicación) y con su IP.
  const alta = await esperarFilas(() => consultarBase(`SELECT TOP (1) Usuario, ISNULL(Ip,''), Origen FROM auditoria.Movimiento
    WHERE Entidad = 'gestion.Gestion' AND Accion = 'ALTA' AND Origen = 'BASE' AND FechaRegistro >= '${desde}' ORDER BY IdMovimiento DESC`));
  expect(alta[0][0].toUpperCase()).toBe(usuario);
  expect(alta[0][1]).not.toBe('');

  // La petición a la API (POST) también quedó, con su código de respuesta.
  const api = await esperarFilas(() => consultarBase(`SELECT TOP (1) Metodo, CodigoHttp, Resultado FROM auditoria.Movimiento
    WHERE Origen = 'API' AND Metodo = 'POST' AND Usuario = '${usuario}' AND FechaRegistro >= '${desde}' ORDER BY IdMovimiento DESC`));
  expect(api[0][2]).toBe('OK');

  // Inicio real (cuando abrió la cuenta), fin = al guardar; la duración la mide el servidor.
  const g = consultarBase(`SELECT TOP (1) DATEDIFF(SECOND, FechaInicio, FechaFin), ISNULL(SegundosReales, -1), ISNULL(CAST(TiemposNoCuadran AS int), -1)
    FROM gestion.Gestion WHERE Comentario LIKE '%auditoría%' AND FechaRegistro >= '${desde}' ORDER BY IdGestion DESC`)[0];
  expect(Number(g[0])).toBeGreaterThanOrEqual(3);
  expect(Number(g[1])).toBe(Number(g[0]));
  expect(g[2]).toBe('0');
});

test('6. las contraseñas NUNCA quedan en la auditoría de peticiones', () => {
  const filtradas = consultarBase(`SELECT COUNT(*) FROM auditoria.Movimiento
    WHERE Origen = 'API' AND Ruta LIKE '/api/acceso%' AND Detalle LIKE '%contrase%' AND Detalle NOT LIKE '%(oculto)%'`);
  expect(filtradas[0][0]).toBe('0');
});

test('7. al terminar su horario se le cierra la sesión (FIN_HORARIO) y ya no puede volver a entrar', async ({ page }) => {
  const usuario = gestor().usuario.toUpperCase();
  const emp = `(SELECT IdEmpleado FROM seguridad.Usuario WHERE Usuario = '${usuario}')`;
  const antes = consultarBase(`SELECT CAST(TieneHorario AS int), ISNULL(CONVERT(char(5), HoraEntrada, 108), 'NULL'), ISNULL(CONVERT(char(5), HoraSalida, 108), 'NULL')
    FROM personal.Empleado WHERE IdEmpleado = ${emp}`)[0];
  const hora = (v: string) => (v.trim() === 'NULL' ? 'NULL' : `'${v.trim()}'`); // char(5): 'NULL' llega con un espacio
  try {
    await entrar(page);
    const desde = ahoraServidor();
    // Su horario terminó hace 1 minuto (entró 8 horas antes): la pantalla lo detecta y cierra la sesión.
    consultarBase(`UPDATE personal.Empleado SET TieneHorario = 1,
        HoraEntrada = CAST(DATEADD(HOUR, -8, SYSDATETIME()) AS time(0)), HoraSalida = CAST(DATEADD(MINUTE, -1, SYSDATETIME()) AS time(0))
      WHERE IdEmpleado = ${emp}`);
    await page.reload(); // vuelve a pedir su horario
    await expect(page).toHaveURL(/\/acceso/, { timeout: 30_000 });
    await expect(page.getByText(/sesión expiró/i)).toBeVisible();
    await expect.poll(() => eventosSesion(usuario, desde).map((f) => f[0])).toContain('FIN_HORARIO');
    // Fuera de su horario ya no puede entrar.
    await intentarEntrar(page, gestor().usuario, gestor().contrasena);
    await expect(page.getByRole('alert').filter({ hasText: /fuera de tu horario/i })).toBeVisible();
  } finally {
    consultarBase(`UPDATE personal.Empleado SET TieneHorario = ${antes[0]}, HoraEntrada = ${hora(antes[1])}, HoraSalida = ${hora(antes[2])}
      WHERE IdEmpleado = ${emp}`);
  }
});
