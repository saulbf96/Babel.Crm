import { test, expect, type Page } from '@playwright/test';
import { abrirCuenta, admin, asegurarCampanaPrueba, cerrarCuenta, entrarComo, historial, jsonApi, pestana } from './ayudantes';
import { consultarBase } from './limpieza';

// SOLO LEE: revisa que lo MIGRADO de BABEL se vea bien en el CRM nuevo (base UNO_CRM_ENSAYO).
// Por cada campaña con cuentas toma cuentas reales de la base (una con promesas, una con gestiones y una que ya salió),
// las abre como administrador y compara lo que se ve contra lo que hay en la base. Abrir una cuenta solo marca
// "cuenta en uso" mientras está abierta (se cierra al terminar); no se guarda nada.
// Requisitos: $env:E2E_SQL_BASE = 'UNO_CRM_ENSAYO' y que el administrador tenga acceso a todas las campañas.

test.skip(!/^UNO_CRM_ENSAYO/.test(process.env.E2E_SQL_BASE ?? ''), 'Solo contra la base migrada ($env:E2E_SQL_BASE = "UNO_CRM_ENSAYO").');

const CAMPANAS = consultarBaseSeguro(`SELECT ca.Nombre FROM campanas.Campana ca
  WHERE ca.Nombre <> 'PRUEBAS E2E' AND ca.Nombre NOT LIKE 'ZZ PLAYWRIGHT%'
    AND EXISTS (SELECT 1 FROM cuentas.Cuenta c WHERE c.IdCampana = ca.IdCampana) ORDER BY ca.Nombre`).map((f) => f[0]);

function consultarBaseSeguro(sql: string): string[][] {
  try { return process.env.E2E_SQL_BASE === 'UNO_CRM_ENSAYO' ? consultarBase(sql) : []; } catch { return []; }
}

const esc = (t: string) => t.replace(/'/g, "''");

/** Cuentas de muestra de la campaña: [tipo, número, idCuenta]. */
function muestras(campana: string): [string, string, string][] {
  const id = `(SELECT IdCampana FROM campanas.Campana WHERE Nombre = '${esc(campana)}')`;
  const filas: [string, string, string][] = [];
  const una = (tipo: string, sql: string) => {
    const [f] = consultarBase(sql);
    if (f && !filas.some((x) => x[2] === f[1])) filas.push([tipo, f[0], f[1]]);
  };
  una('con promesas', `SELECT TOP 1 c.NumeroCuenta, c.IdCuenta FROM gestion.Promesa p JOIN cuentas.Cuenta c ON c.IdCuenta = p.IdCuenta
    WHERE p.IdCampana = ${id} AND c.Activo = 1 ORDER BY p.IdPromesa DESC`);
  una('con gestiones', `SELECT TOP 1 c.NumeroCuenta, c.IdCuenta FROM gestion.Gestion g JOIN cuentas.Cuenta c ON c.IdCuenta = g.IdCuenta
    WHERE g.IdCampana = ${id} AND c.Activo = 1 ORDER BY g.IdGestion DESC`);
  una('vigente', `SELECT TOP 1 NumeroCuenta, IdCuenta FROM cuentas.Cuenta WHERE IdCampana = ${id} AND Activo = 1 ORDER BY IdCuenta DESC`);
  una('ya salió', `SELECT TOP 1 NumeroCuenta, IdCuenta FROM cuentas.Cuenta WHERE IdCampana = ${id} AND Activo = 0
    AND NumeroCuenta NOT LIKE 'HIST-%' ORDER BY IdCuenta DESC`);
  return filas;
}

/** Número entre paréntesis de la pestaña: "Gestiones (12)" → 12. */
async function conteoPestana(page: Page, nombre: string): Promise<number> {
  const texto = await historial(page).getByRole('tab', { name: new RegExp(`^${nombre}`) }).innerText();
  return Number((/\((\d+)\)/.exec(texto.replace(/,/g, '')) ?? [])[1] ?? -1);
}

function errores(page: Page): string[] {
  const lista: string[] = [];
  page.on('pageerror', (e) => lista.push(e.message));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) lista.push(`${r.status()} ${r.url()}`); });
  return lista;
}

for (const campana of CAMPANAS) {
  test(`${campana}: sus cuentas migradas se ven completas y sin errores`, async ({ page }) => {
    test.setTimeout(300_000);
    const fallas = errores(page);
    await entrarComo(page, admin());
    await asegurarCampanaPrueba(page, campana);
    await page.goto('/gestion/nueva');

    for (const [tipo, numero, idCuenta] of muestras(campana)) {
      await test.step(`${tipo}: ${numero}`, async () => {
        const [b] = consultarBase(`SELECT c.NombreCliente, ISNULL(CONVERT(varchar(30), c.Saldo), ''),
            (SELECT COUNT(*) FROM gestion.Gestion WHERE IdCuenta = c.IdCuenta),
            (SELECT COUNT(*) FROM gestion.Promesa WHERE IdCuenta = c.IdCuenta),
            (SELECT COUNT(*) FROM gestion.PagoReportado WHERE IdCuenta = c.IdCuenta),
            (SELECT COUNT(*) FROM cuentas.Telefono WHERE IdCuenta = c.IdCuenta),
            (SELECT COUNT(*) FROM cuentas.Domicilio WHERE IdCuenta = c.IdCuenta)
          FROM cuentas.Cuenta c WHERE c.IdCuenta = ${idCuenta}`);
        const [nombre, , gestiones, promesas, pagos, telefonos, domicilios] = b;

        await abrirCuenta(page, numero);
        const datos = page.getByRole('region', { name: 'Datos de la cuenta' });
        if (nombre && nombre !== 'NULL') await expect(datos).toContainText(nombre.trim().split(' ')[0]);

        // Teléfonos: los mismos que en la base
        const filasTel = page.getByRole('region', { name: 'Teléfonos' }).locator('tbody tr').filter({ has: page.locator('button.boton-telefono') });
        expect.soft(await filasTel.count(), `teléfonos de ${numero}`).toBe(Number(telefonos));

        // Historial: cada pestaña abre y su conteo cuadra con la base
        expect.soft(await conteoPestana(page, 'Gestiones'), `gestiones de ${numero}`).toBe(Number(gestiones));
        expect.soft(await conteoPestana(page, 'Promesas'), `promesas de ${numero}`).toBe(Number(promesas));
        expect.soft(await conteoPestana(page, 'Pagos reportados'), `pagos reportados de ${numero}`).toBe(Number(pagos));
        for (const p of ['Gestiones', 'Promesas', 'Negociaciones', 'Pagos reportados', 'Próximas llamadas', 'Domicilios y correo']) {
          await pestana(page, p);
          await expect(historial(page).locator('table')).toBeVisible();
        }
        if (Number(domicilios) > 0) await expect(historial(page)).not.toContainText('Sin domicilios registrados.');

        // Gestiones de días anteriores (todas las migradas) no se pueden anular
        await pestana(page, 'Gestiones');
        if (Number(gestiones) > 0) {
          const hoy = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
          const deOtroDia = historial(page).locator('tbody tr').filter({ hasNotText: hoy });
          await expect(deOtroDia.first().getByRole('button', { name: /Anular/ })).toHaveCount(0);
        }

        // Datos de la campaña (layout o lo que traía BABEL)
        await expect(page.getByText('No se pudo completar')).toBeHidden();
        await cerrarCuenta(page);
      });
    }
    await asegurarCampanaPrueba(page);
    expect(fallas, `Errores en ${campana}:\n${fallas.join('\n')}`).toEqual([]);
  });
}

test('búsqueda en la campaña más grande: por número y por nombre responde en menos de 3 segundos', async ({ page }) => {
  const [grande] = consultarBase(`SELECT TOP 1 ca.Nombre, c.NumeroCuenta, c.NombreCliente FROM campanas.Campana ca
    CROSS APPLY (SELECT TOP 1 NumeroCuenta, NombreCliente FROM cuentas.Cuenta WHERE IdCampana = ca.IdCampana AND Activo = 1 AND NombreCliente IS NOT NULL ORDER BY IdCuenta DESC) c
    ORDER BY (SELECT COUNT_BIG(*) FROM cuentas.Cuenta x WHERE x.IdCampana = ca.IdCampana) DESC`);
  const [campana, numero, nombre] = grande;
  await entrarComo(page, admin());
  await asegurarCampanaPrueba(page, campana);
  for (const texto of [numero, nombre.trim().split(' ').slice(0, 2).join(' ')]) {
    const inicio = Date.now();
    const r = await jsonApi<unknown[]>(page, 'GET', `/api/gestion/cuentas?texto=${encodeURIComponent(texto)}`);
    const ms = Date.now() - inicio;
    test.info().annotations.push({ type: 'tiempo', description: `${campana} "${texto}": ${ms} ms, ${r.length} resultados` });
    expect(r.length).toBeGreaterThan(0);
    expect(ms, `buscar "${texto}" tardó ${ms} ms`).toBeLessThan(3000);
  }
  await asegurarCampanaPrueba(page);
});

test('pantallas de administración con los datos migrados: abren rápido y sin errores en cada campaña grande', async ({ page }) => {
  test.setTimeout(600_000);
  const fallas = errores(page);
  await entrarComo(page, admin());
  const grandes = consultarBase(`SELECT TOP 3 ca.Nombre FROM campanas.Campana ca
    ORDER BY (SELECT COUNT_BIG(*) FROM cuentas.Cuenta x WHERE x.IdCampana = ca.IdCampana) DESC`).map((f) => f[0]);
  for (const campana of grandes) {
    await asegurarCampanaPrueba(page, campana);
    for (const [ruta, titulo] of [
      ['/administracion/promesas', 'Promesas y negociaciones'], ['/administracion/empleados', 'Consulta de empleados'],
      ['/administracion/usuarios', 'Usuarios'], ['/administracion/bajas', 'Bajas de personal'],
      ['/administracion/carga-asignaciones', 'Carga de asignaciones'], ['/administracion/configuracion', 'Configuración'],
      ['/administracion/campanas', 'Campañas'], ['/administracion/asignar-personal', 'Asignación de cartera'],
    ] as const) {
      await test.step(`${campana} · ${titulo}`, async () => {
        const inicio = Date.now();
        await page.goto(ruta);
        await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle', { timeout: 60_000 });
        const ms = Date.now() - inicio;
        test.info().annotations.push({ type: 'tiempo', description: `${campana} · ${titulo}: ${ms} ms` });
        expect.soft(ms, `${titulo} en ${campana} tardó ${ms} ms`).toBeLessThan(15_000);
        await expect(page.getByText('No se pudo completar')).toBeHidden();
      });
    }
    // Promesas: los filtros también responden con cientos de miles de registros
    await page.goto('/administracion/promesas');
    for (const estatus of ['Vencidas', 'Canceladas', 'Todas', 'Activas']) {
      await page.locator('mat-button-toggle', { hasText: estatus }).first().click();
      await page.waitForLoadState('networkidle', { timeout: 60_000 });
      await expect(page.getByText('No se pudo completar')).toBeHidden();
    }
  }
  await asegurarCampanaPrueba(page);
  expect(fallas, fallas.join('\n')).toEqual([]);
});
