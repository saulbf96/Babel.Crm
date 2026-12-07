import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Borra lo que guardaron las pruebas en la cuenta de prueba (gestiones "Prueba Playwright…"
// y sus promesas/negociaciones/pagos). Úsala en test.beforeEach de las pruebas que guardan datos.
// SOLO base local: por defecto localhost / BABEL_UNIFICADA (se cambian con $env:E2E_SQL_SERVIDOR y $env:E2E_SQL_BASE).
export function limpiarDatosDePrueba(): void {
  const servidor = process.env.E2E_SQL_SERVIDOR ?? 'localhost';
  const base = process.env.E2E_SQL_BASE ?? 'BABEL_UNIFICADA';
  const script = path.join(__dirname, '..', 'limpieza', 'limpiar-pruebas.sql');
  execFileSync('sqlcmd', ['-S', servidor, '-E', '-I', '-f', '65001', '-b', '-d', base, '-i', script], {
    stdio: 'inherit',
  });
}
