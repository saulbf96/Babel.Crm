import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Borra lo que guardaron las pruebas en la cuenta de prueba (gestiones "Prueba Playwright…"
// y sus promesas/negociaciones/pagos). Úsala en test.beforeEach de las pruebas que guardan datos.
// SOLO base local: por defecto localhost / BABEL_UNIFICADA (se cambian con $env:E2E_SQL_SERVIDOR y $env:E2E_SQL_BASE).
// Con la base nueva: $env:E2E_SQL_BASE = 'UNO_CRM_ENSAYO' y $env:E2E_CAMPANA = 'PRUEBAS E2E'.
// Servidor con usuario de SQL: $env:E2E_SQL_USUARIO (la contraseña va en $env:SQLCMDPASSWORD, que sqlcmd lee solo).
// Sin usuario: tu cuenta de Windows (-E), como en la base local.
const autenticacion = (): string[] => (process.env.E2E_SQL_USUARIO ? ['-U', process.env.E2E_SQL_USUARIO] : ['-E']);

export function limpiarDatosDePrueba(): void {
  const servidor = process.env.E2E_SQL_SERVIDOR ?? 'localhost';
  const base = process.env.E2E_SQL_BASE ?? 'BABEL_UNIFICADA';
  // Base nueva (UNO_CRM_ENSAYO): esquemas nuevos, su propio script.
  const archivo = base === 'BABEL_UNIFICADA' ? 'limpiar-pruebas.sql' : 'limpiar-pruebas-uno.sql';
  const script = path.join(__dirname, '..', 'limpieza', archivo);
  execFileSync('sqlcmd', ['-S', servidor, ...autenticacion(), '-I', '-f', '65001', '-b', '-d', base, '-i', script], {
    stdio: 'inherit',
  });
}

/**
 * Consulta de SOLO LECTURA a la base de las pruebas (p. ej. buscar una cuenta migrada de cada campaña).
 * Regresa las filas como texto, columnas separadas por "|".
 */
export function consultarBase(sql: string): string[][] {
  const servidor = process.env.E2E_SQL_SERVIDOR ?? 'localhost';
  const base = process.env.E2E_SQL_BASE ?? 'BABEL_UNIFICADA';
  const salida = execFileSync('sqlcmd', ['-S', servidor, ...autenticacion(), '-I', '-f', '65001', '-b', '-d', base, '-h', '-1', '-W', '-s', '\u001F', // separador que no sale en los datos ('|' partía columnas como "0|GESTOR")
    '-Q', `SET NOCOUNT ON; ${sql}`], { encoding: 'utf-8' });
  return salida.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0).map((l) => l.split('\u001F').map((c) => c.trim())); // sqlcmd pinta el vacío como ' '
}

// ---------------------------------------------------------------- que una falla NO salte las demás
// Si una prueba falla, Playwright reinicia el proceso y sigue con la siguiente: se pierden las variables del
// archivo y se vuelve a correr beforeAll. Por eso lo que se comparte entre pruebas (usuario creado, ids) se guarda
// en test-results (Playwright lo vacía al empezar cada corrida) y la limpieza se hace UNA vez por archivo.
import fs from 'node:fs';
const carpetaEstado = path.join(__dirname, '..', 'test-results', '.estado');

export function leerEstado<T extends object>(archivo: string, inicial: T): T {
  const f = path.join(carpetaEstado, `${archivo}.json`);
  return fs.existsSync(f) ? { ...inicial, ...JSON.parse(fs.readFileSync(f, 'utf8')) } : inicial;
}

export function guardarEstado(archivo: string, valor: object): void {
  fs.mkdirSync(carpetaEstado, { recursive: true });
  fs.writeFileSync(path.join(carpetaEstado, `${archivo}.json`), JSON.stringify(valor));
}

export function limpiarUnaVez(archivo: string): void {
  const marca = path.join(carpetaEstado, `${archivo}.limpio`);
  if (fs.existsSync(marca)) return;
  limpiarDatosDePrueba();
  fs.mkdirSync(carpetaEstado, { recursive: true });
  fs.writeFileSync(marca, '');
}
