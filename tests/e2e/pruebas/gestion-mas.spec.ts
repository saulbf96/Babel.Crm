import { test, expect, type Page } from '@playwright/test';
import {
  abrirCuenta, admin, asegurarCampanaPrueba, captura, cerrarAvisos, cerrarCuenta, codigoApi, comentarioPrueba, CUENTA_PRUEBA,
  elegirTelefono, entrar, entrarComo, fechaEnDias, guardarGestion, guardarSinContacto, historial, jsonApi, llenarAutorizacion,
  llenarListas, pestana, ventana,
} from './ayudantes';
import { consultarBase, limpiarDatosDePrueba } from './limpieza';

// GUARDA en la cuenta de prueba (todo con comentario "Prueba Playwright…"; la limpieza lo borra):
// lo que faltaba de Gestión además de gestion-completa / promesa / negociacion / anular-gestion / reporte-pago.
test.beforeEach(() => limpiarDatosDePrueba());

const buscador = (page: Page) => page.getByPlaceholder('Buscar por cuenta, nombre o teléfono');

interface Tipo { idTipoGestion: number; idPadre?: number | null; nombre: string; contacto?: string | null; accion?: string | null }
const bonito = (t: string) => t.split(' > ').map((x) => x.trim().toLowerCase()).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(' › ');

// ================================================================ BUSCAR
test('busca la cuenta por nombre del cliente y por teléfono', async ({ page }) => {
  await entrar(page);
  const [cuenta] = await jsonApi<{ idCuenta: number; nombreCliente: string }[]>(page, 'GET', `/api/gestion/cuentas?texto=${CUENTA_PRUEBA}`);
  const telefonos = await jsonApi<{ numero: string }[]>(page, 'GET', `/api/gestion/cuentas/${cuenta.idCuenta}/telefonos`);

  for (const texto of [cuenta.nombreCliente, telefonos[0].numero]) {
    await buscador(page).fill(texto);
    await buscador(page).press('Enter');
    const resultados = page.getByRole('listbox', { name: 'Cuentas encontradas' });
    const datos = page.getByRole('region', { name: 'Datos de la cuenta' });
    await expect(resultados.getByText(CUENTA_PRUEBA).or(datos.getByText(`Cuenta ${CUENTA_PRUEBA}`)).first()).toBeVisible();
    if (await datos.isVisible()) await cerrarCuenta(page);
  }
});

test('una búsqueda sin resultados avisa', async ({ page }) => {
  await entrar(page);
  await buscador(page).fill('ZZZ NO EXISTE 987654');
  await buscador(page).press('Enter');
  await expect(page.getByText(/No hay cuentas que coincidan en/)).toBeVisible();
});

// 11/12/2026 (regla del negocio): si la cuenta ya no vino en la carga de hoy (retirada, pagó u otro despacho) se consulta
// con su historial, pero NO se gestiona: franja arriba, sin captura ni botones que cambien algo, y el servidor la rechaza.
test('una cuenta inactiva se consulta, pero no se le puede guardar gestión', async ({ page }) => {
  const [fila] = consultarBase(`SELECT TOP 1 ca.Nombre, c.NumeroCuenta, c.IdCuenta FROM cuentas.Cuenta c
    JOIN campanas.Campana ca ON ca.IdCampana = c.IdCampana WHERE c.Activo = 0 AND ca.Nombre <> 'PRUEBAS E2E' ORDER BY c.IdCuenta`);
  test.skip(!fila, 'No hay cuentas inactivas en la base.');
  const [campana, numero, idCuenta] = fila;
  await entrarComo(page, admin());
  await asegurarCampanaPrueba(page, campana);
  await page.goto('/gestion/nueva');
  await abrirCuenta(page, numero);
  const SOLO_CONSULTA = 'Esta cuenta ya no viene en la asignación de hoy (fue retirada, pagó o pasó a otro despacho). Solo se puede consultar.';

  // La franja (como la de "cuenta en uso") dice por qué, desde que se abre.
  await expect(page.getByRole('alert').filter({ hasText: SOLO_CONSULTA })).toBeVisible();
  // El historial se ve.
  await expect(historial(page)).toBeVisible();
  await expect(historial(page).getByRole('tab', { name: /^Gestiones/ })).toBeVisible();
  // Nada para capturar ni cambiar.
  await expect(captura(page)).toContainText('Solo consulta');
  await expect(captura(page).getByRole('button', { name: /Guardar gestión/ })).toHaveCount(0);
  await expect(captura(page).getByLabel('Comentario')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Negociar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Agregar teléfono/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Editar de quién es/ })).toHaveCount(0);
  const telefonos = page.getByRole('region', { name: 'Teléfonos' }).locator('button.boton-telefono');
  for (let i = 0; i < (await telefonos.count()); i++) await expect(telefonos.nth(i)).toBeDisabled();
  await pestana(page, 'Domicilios');
  await expect(page.getByRole('button', { name: /Agregar domicilio o correo/ })).toHaveCount(0);

  // Aunque alguien se salte la pantalla y llame la API, el servidor lo rechaza con el mismo mensaje.
  // (Agregar teléfono: la petición es válida y llega hasta la regla de la base.)
  const r = await page.request.post(`/api/gestion/cuentas/${idCuenta}/telefonos`, {
    headers: { 'X-UnoContact-Crm': '1' }, failOnStatusCode: false,
    data: { numero: '5599990077', tipo: null, calificacion: null, origen: null },
  });
  expect(r.status()).toBe(400);
  expect(JSON.stringify(await r.json())).toContain('ya no viene en la asignación de hoy');
  const guardados = consultarBase(`SELECT COUNT(*) FROM cuentas.Telefono WHERE IdCuenta = ${Number(idCuenta)} AND Numero = '5599990077'`);
  expect(guardados[0][0]).toBe('0');
  await cerrarCuenta(page);
  await asegurarCampanaPrueba(page);
});

// ================================================================ TELÉFONOS, DOMICILIOS Y CORREO
test('un teléfono que no tiene 10 dígitos no se acepta', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await page.getByRole('region', { name: 'Teléfonos' }).getByRole('button', { name: /Agregar teléfono/ }).click();
  const v = ventana(page, 'Agregar teléfono');
  await v.getByLabel('Teléfono (10 dígitos)').fill('55123');
  await v.getByRole('button', { name: 'Agregar' }).click();
  await expect(v).toBeVisible(); // no se cierra: no lo aceptó
  await v.getByRole('button', { name: 'Cancelar' }).click();
  await expect(v).toHaveCount(0);
  // Con la ventana abierta la pantalla de atrás queda oculta; se revisa ya cerrada.
  await expect(page.getByRole('region', { name: 'Teléfonos' })).not.toContainText('55123');
  await cerrarCuenta(page);
});

test('domicilio: agrega uno, lo edita y el cambio se queda; un correo mal escrito no se acepta', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await pestana(page, 'Domicilios y correo');
  await historial(page).getByRole('button', { name: /Agregar domicilio o correo/ }).click();
  let v = ventana(page, 'Agregar domicilio o correo');
  await v.getByLabel('Calle y número').fill('PRUEBA PLAYWRIGHT 456');
  await v.getByLabel('Colonia').fill('Roma');
  await v.getByLabel('Código postal').fill('06700');
  await v.getByLabel('Correo').fill('esto-no-es-correo');
  await v.getByRole('button', { name: /Guardar|Agregar/ }).last().click();
  await expect(v.getByRole('alert')).toBeVisible(); // correo mal escrito
  await v.getByLabel('Correo').fill('');
  await v.getByRole('button', { name: /Guardar|Agregar/ }).last().click();
  await expect(v).toBeHidden();

  const fila = historial(page).getByRole('row').filter({ hasText: 'PRUEBA PLAYWRIGHT 456' });
  await fila.getByRole('button', { name: 'Editar domicilio y correo' }).click();
  v = ventana(page, 'Editar domicilio y correo');
  await v.getByLabel('Colonia').fill('Condesa');
  await v.getByRole('button', { name: /Guardar/ }).last().click();
  await expect(v).toBeHidden();
  await cerrarCuenta(page);
  await abrirCuenta(page);
  await pestana(page, 'Domicilios y correo');
  await expect(historial(page).getByRole('row').filter({ hasText: 'PRUEBA PLAYWRIGHT 456' })).toContainText(/Condesa/i);
  await cerrarCuenta(page);
});

// ================================================================ REGISTRAR
test('recorre TODAS las ramas del árbol de tipificación (sin promesa ni pago): cada una se guarda', async ({ page }) => {
  test.setTimeout(900_000);
  await entrar(page);
  const tipos = await jsonApi<Tipo[]>(page, 'GET', '/api/gestion/tipos');
  const hijos = (id: number) => tipos.filter((t) => t.idPadre === id);
  const ruta = (t: Tipo): Tipo[] => (t.idPadre ? [...ruta(tipos.find((x) => x.idTipoGestion === t.idPadre)!), t] : [t]);
  const hojas = tipos.filter((t) => hijos(t.idTipoGestion).length === 0 && !['PROMESA', 'PAGO'].includes(t.accion ?? ''));
  expect(hojas.length).toBeGreaterThan(0);

  await abrirCuenta(page);
  for (const hoja of hojas) {
    const camino = ruta(hoja);
    await test.step(camino.map((t) => bonito(t.nombre)).join(' › '), async () => {
      await elegirTelefono(page);
      const c = captura(page);
      await c.getByRole('button', { name: camino[0].contacto === 'NO' ? 'No' : 'Sí', exact: true }).click();
      for (const t of camino) await c.locator('button.opcion.cielo').filter({ hasText: new RegExp(`^\\s*${bonito(t.nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) }).first().click();
      await llenarListas(c);
      for (const campo of await c.locator('input[type="text"]:visible, input[type="number"]:visible, input[type="date"]:visible').all()) {
        if ((await campo.inputValue()) !== '' || (await campo.getAttribute('placeholder')) === 'Buscar por cuenta, nombre o teléfono') continue;
        // "Siguiente llamada (opcional)" no es de la rama: si se llena sin hora la app (bien) no deja guardar.
        if ((await campo.evaluate((e) => e.closest('label')?.textContent ?? '')).includes('Siguiente llamada')) continue;
        const tipo = await campo.getAttribute('type');
        await campo.fill(tipo === 'number' ? '1' : tipo === 'date' ? fechaEnDias(0) : 'Prueba');
      }
      await guardarGestion(page, comentarioPrueba(`rama ${hoja.idTipoGestion}`));
      await cerrarAvisos(page, 1000);
    });
  }
  await cerrarCuenta(page);
});

test('no guarda sin tipificar', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  // Sin decir si hubo contacto
  await c.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(c.getByRole('alert').first()).toContainText('Indica si tuviste contacto');
  // Con contacto "No" pero sin decir qué pasó (el comentario aparece hasta elegir la opción)
  await c.getByRole('button', { name: 'No', exact: true }).click();
  await c.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(c.getByRole('alert').first()).toContainText(/Elige/);
  await expect(historial(page).getByRole('tab', { name: /^Gestiones/ })).toHaveText(/\(0\)/);
  await c.getByRole('button', { name: 'Cancelar' }).click();
  await cerrarCuenta(page);
});

test('cerrar la cuenta con una gestión a medias pregunta; "Seguir aquí" no la cierra', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();
  await expect(page.getByText('Tienes una gestión sin guardar.')).toBeVisible();
  await page.getByRole('button', { name: 'Seguir aquí' }).click();
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toBeVisible();
  await captura(page).getByRole('button', { name: 'Cancelar' }).click();
  await cerrarCuenta(page);
});

test('los tiempos corren al marcar y la productividad del día sube al guardar', async ({ page }) => {
  await entrar(page);
  const prod = page.getByLabel('Tu productividad de hoy');
  const gestionesHoy = async () => Number((/Hoy:\s*(\d+)/.exec((await prod.innerText()).replace(/,/g, '')) ?? [])[1] ?? 0);
  const antes = await gestionesHoy();
  await abrirCuenta(page);
  await elegirTelefono(page);
  await page.waitForTimeout(2500);
  await expect(page.getByLabel('Tiempos')).not.toContainText(/Llamada\s*00:00/);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  await guardarGestion(page, comentarioPrueba('productividad'));
  await expect.poll(gestionesHoy, { timeout: 15_000 }).toBe(antes + 1);
  await cerrarCuenta(page);
});

test('no deja agendar la siguiente llamada en una fecha pasada', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'No', exact: true }).click();
  await c.getByRole('button', { name: 'No contesta', exact: true }).click();
  await c.getByLabel('Siguiente llamada (opcional)').fill(fechaEnDias(-1));
  await c.getByLabel('Hora', { exact: true }).fill('10:00');
  const comentario = comentarioPrueba('agenda pasada');
  await c.getByLabel('Comentario').fill(comentario);
  await c.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(c.getByRole('alert').first()).toContainText('todavía no pasan');
  // Y NO se guardó la gestión (antes se guardaba y solo fallaba la agenda: gestión duplicada al reintentar)
  await page.waitForTimeout(1500);
  expect(consultarBase(`SELECT COUNT(*) FROM gestion.Gestion WHERE Comentario = N'${comentario}'`)[0][0]).toBe('0');
  await c.getByRole('button', { name: 'Cancelar' }).click();
  await cerrarCuenta(page);
});

// ================================================================ PROMESA Y NEGOCIACIÓN
async function irAPromesaParcial(page: Page): Promise<void> {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Parcial$/i }).click();
}

test('reglas de la promesa: monto 0 y fecha más allá de los días permitidos no se guardan', async ({ page }) => {
  await irAPromesaParcial(page);
  const c = captura(page);
  await llenarListas(c);
  const comentario = comentarioPrueba('promesa mala');
  await c.getByLabel('Comentario').fill(comentario);

  await c.getByLabel('Monto', { exact: true }).fill('0');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(1));
  await c.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(c.getByRole('alert').first()).toBeVisible();

  await c.getByLabel('Monto', { exact: true }).fill('100');
  await c.getByLabel('Fecha de pago', { exact: true }).fill(fechaEnDias(400));
  await c.getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(c.getByRole('alert').first()).toBeVisible();

  await expect(historial(page)).not.toContainText(comentario);
  await c.getByRole('button', { name: 'Cancelar' }).click();
  await cerrarCuenta(page);
});

test('negociación: editar un pago, "Deshacer cambios", "Usar en la gestión", "Cambiar" y "Quitar"', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  await elegirTelefono(page);
  const c = captura(page);
  await c.getByRole('button', { name: 'Sí', exact: true }).click();
  await c.getByRole('button', { name: /^Promesa de pago$/i }).click();
  await c.getByRole('button', { name: /^Liquidación con descuento$/i }).click();
  await c.getByRole('button', { name: /Calcular descuento|Calcular pagos/ }).click();

  let v = ventana(page, /^Negociar/);
  await v.getByLabel('Descuento (%)').fill('10');
  await v.getByLabel('Número de pagos').fill('3');
  const primero = v.locator('input[aria-label^="Cantidad del"]').first();
  const original = await primero.inputValue();
  await primero.fill(String(Number(original) + 10));
  await v.getByRole('button', { name: 'Deshacer cambios' }).click();
  await expect(primero).toHaveValue(original);
  await v.getByRole('button', { name: 'Usar en la gestión' }).click();
  await expect(v).toBeHidden();
  await expect(c).toContainText('Negociación.');

  await c.getByRole('button', { name: 'Cambiar', exact: true }).click();
  v = ventana(page, /^Negociar/);
  await expect(v).toBeVisible();
  await v.getByRole('button', { name: 'Cancelar' }).click();
  await expect(c).toContainText('Negociación.'); // cancelar no la quita

  await c.getByRole('button', { name: 'Quitar', exact: true }).click();
  await expect(c).not.toContainText('Negociación.');
  await c.getByRole('button', { name: 'Cancelar' }).click();
  await cerrarCuenta(page);
});

test('el botón "Negociar" de la cuenta abre la calculadora de negociación', async ({ page }) => {
  await entrar(page);
  const { permisos } = await jsonApi<{ permisos: string[] }>(page, 'GET', '/api/sesion');
  await abrirCuenta(page);
  const boton = page.getByRole('region', { name: 'Datos de la cuenta' }).getByRole('button', { name: /Negociar/ });
  await expect(boton).toHaveCount(permisos.includes('gestion-negociar') ? 1 : 0);
  if (permisos.includes('gestion-negociar')) {
    await boton.click();
    const v = ventana(page, /^Negociar/);
    await expect(v).toBeVisible();
    await v.getByRole('button', { name: 'Cancelar' }).click();
  }
  await cerrarCuenta(page);
});

// ================================================================ ANULAR
test('anular: con la contraseña equivocada del autorizador no anula; con la buena sí y se ve quién autorizó', async ({ page }) => {
  await entrar(page);
  await abrirCuenta(page);
  const comentario = comentarioPrueba('anular clave');
  await guardarSinContacto(page, comentario);
  await pestana(page, 'Gestiones');
  const fila = historial(page).getByRole('row').filter({ hasText: comentario });

  await fila.getByRole('button', { name: /Anular/ }).click();
  let v = ventana(page, /^Anular gestión de/);
  const pideClave = await llenarAutorizacion(v, 'Prueba: contraseña equivocada a propósito', 'Equivocada123!');
  test.skip(!pideClave, 'E2E_USUARIO tiene permiso de anular: no se le pide clave.');
  await v.getByRole('button', { name: 'Autorizar y anular' }).click();
  await expect(v.getByRole('alert')).toBeVisible();
  await v.getByRole('button', { name: 'No anular' }).click();
  await expect(fila).not.toContainText('Anulada');

  await fila.getByRole('button', { name: /Anular/ }).click();
  v = ventana(page, /^Anular gestión de/);
  await llenarAutorizacion(v, 'Prueba: ahora sí con la clave correcta');
  await v.getByRole('button', { name: 'Autorizar y anular' }).click();
  await expect(v).toBeHidden();
  await expect(fila).toContainText('Anulada');
  await expect(fila).toContainText(`autorizó ${admin().usuario.toUpperCase()}`);
  await cerrarCuenta(page);
});

// ================================================================ HERRAMIENTAS Y RECESO
test('calculadora y nota: minimizar, volver a abrir y cerrar; borrar el texto de la nota', async ({ page }) => {
  await entrar(page);
  await page.getByRole('button', { name: 'Calculadora' }).click();
  await page.getByRole('button', { name: 'Minimizar calculadora' }).click();
  await expect(page.getByRole('region', { name: 'Calculadora' })).toBeHidden();
  await page.getByRole('button', { name: 'Abrir calculadora' }).last().click();
  await expect(page.getByRole('region', { name: 'Calculadora' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar calculadora' }).click();

  await page.getByRole('button', { name: 'Notas' }).click();
  const texto = page.getByRole('textbox', { name: 'Texto de la nota' });
  await texto.fill('Prueba Playwright: texto para borrar');
  await page.getByRole('button', { name: 'Minimizar nota' }).click();
  await expect(page.getByRole('region', { name: 'Nota rápida' })).toBeHidden();
  await page.getByRole('button', { name: 'Abrir nota' }).last().click();
  await expect(texto).toHaveValue('Prueba Playwright: texto para borrar');
  await texto.fill('');
  await page.waitForTimeout(3000); // se guarda sola
  await page.reload();
  if ((await page.getByRole('region', { name: 'Nota rápida' }).count()) === 0) await page.getByRole('button', { name: 'Notas' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto de la nota' })).toHaveValue('');
  await page.getByRole('button', { name: 'Cerrar nota' }).click();
});

test('receso: si se pasa del tiempo permitido lo marca como excedido', async ({ page }) => {
  await page.clock.install();
  await entrar(page);
  await page.getByRole('button', { name: /Receso/ }).click();
  await page.getByRole('menuitem').first().click();
  const permitido = Number((/Tiempo permitido: (\d+) min/.exec(await page.getByText(/Tiempo permitido:/).innerText()) ?? [])[1] ?? 0);
  test.skip(!permitido, 'Ese receso no tiene tiempo máximo.');
  await page.getByRole('button', { name: 'Sí, iniciar receso' }).click();
  await expect(page.getByRole('heading', { name: /Estás en receso/ })).toBeVisible();
  await page.clock.fastForward(`${String(permitido + 1).padStart(2, '0')}:00`);
  await expect(page.getByText(/Te pasaste \d+ min/)).toBeVisible();
  await page.getByRole('button', { name: /Regresar a trabajar/ }).click();
  await expect(page.getByRole('heading', { name: /Estás en receso/ })).toBeHidden();
});

test('el gestor no puede llamar la API de pantallas que no tiene (403)', async ({ page }) => {
  await entrar(page);
  const { permisos } = await jsonApi<{ permisos: string[] }>(page, 'GET', '/api/sesion');
  for (const [clave, url] of [['usuarios', '/api/usuarios'], ['campanas', '/api/campanas'], ['bajas', '/api/bajas'], ['promesas', '/api/promesas']]) {
    if (!permisos.includes(clave)) expect(await codigoApi(page, 'GET', url), url).toBe(403);
  }
});
