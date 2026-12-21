import { expect, CARPETA, sinCarpeta, type Locator, type Page } from './base';
import fs from 'node:fs';
import path from 'node:path';

// Pasos que se repiten en varias pruebas. Si cambia la pantalla, se arregla SOLO aquí.
// Las contraseñas NUNCA van en el código: salen de variables de la PowerShell.
//   $env:E2E_USUARIO / $env:E2E_CONTRASENA              -> gestor (telefónico), entra a Gestión
//   $env:E2E_ADMIN_USUARIO / $env:E2E_ADMIN_CONTRASENA  -> Administrador de la campaña de la cuenta de prueba

/** Cuenta de prueba (está en BANCO_AZTECA_LEGAL). Las pruebas que guardan SOLO tocan esta cuenta. */
export const CUENTA_PRUEBA = '1-99-9999-999999';

/** Todo lo que guardan las pruebas lleva este inicio en el comentario: así lo borra la limpieza. */
export const MARCA = 'Prueba Playwright';

export function comentarioPrueba(que: string): string {
  return `${MARCA} ${que} ${Date.now()}`;
}

function variable(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta $env:${nombre} en la PowerShell.`);
  return valor;
}

export const gestor = () => ({ usuario: variable('E2E_USUARIO'), contrasena: variable('E2E_CONTRASENA') });
export const admin = () => ({ usuario: variable('E2E_ADMIN_USUARIO'), contrasena: variable('E2E_ADMIN_CONTRASENA') });

/** Inicia sesión con el usuario dado y espera a salir de la pantalla de acceso. */
export async function entrarComo(page: Page, cuenta: { usuario: string; contrasena: string }): Promise<void> {
  // Se reutiliza la sesión de la vez anterior (como dejar el navegador abierto): así no se pasa del límite
  // de 10 inicios de sesión por minuto. Si ya no sirve (cerró sesión, expiró), se entra de nuevo.
  const archivo = path.join(__dirname, '..', '.auth', `${cuenta.usuario.toUpperCase()}.json`);
  if (fs.existsSync(archivo)) {
    await page.context().addCookies(JSON.parse(fs.readFileSync(archivo, 'utf-8')).cookies);
    await page.goto('/');
    await page.waitForURL((url) => url.pathname.replace(/\/+$/, '') !== CARPETA, { timeout: 15000 }).catch(() => undefined);
    if (!/\/(acceso|cambiar-contrasena)/.test(new URL(page.url()).pathname)) {
      await cerrarFlotantes(page);
      return;
    }
    await page.context().clearCookies();
  }
  await intentarEntrar(page, cuenta.usuario, cuenta.contrasena);
  await expect(page).not.toHaveURL(/\/acceso/);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  await page.context().storageState({ path: archivo });
  await cerrarFlotantes(page);
}

/**
 * La nota rápida y la calculadora se quedan abiertas entre sesiones y tapan botones: si están abiertas, se cierran.
 */
export async function cerrarFlotantes(page: Page): Promise<void> {
  for (const nombre of ['Cerrar nota', 'Cerrar calculadora']) {
    const boton = page.getByRole('button', { name: nombre });
    if (await boton.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await boton.click();
  }
}

/**
 * Una ventana por su título. (Los avisos verdes/rojos TAMBIÉN son ventanas, por eso no basta getByRole('dialog').)
 */
export function ventana(page: Page, titulo: string | RegExp): Locator {
  return page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: titulo }) });
}

/** Inicia sesión como gestor y llega a Gestión. */
export async function entrar(page: Page): Promise<void> {
  await entrarComo(page, gestor());
  if (!/gestion\/nueva/.test(page.url())) await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/gestion\/nueva/);
}

/** Abre una cuenta desde el buscador de Gestión (con una sola coincidencia se abre sola). */
export async function abrirCuenta(page: Page, numero = CUENTA_PRUEBA): Promise<void> {
  await page.getByPlaceholder('Buscar por cuenta, nombre o teléfono').fill(numero);
  // Si otro la tiene abierta sale el aviso "Cuenta en uso" encima: se cierra para poder trabajar.
  await cerrarAvisos(page, 2500);
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toContainText(`Cuenta ${numero}`);
}

/**
 * Los avisos (verde, rojo, "Cuenta en uso") son ventanas que tapan la pantalla unos segundos: se cierran con Escape.
 * `espera` = cuánto esperar a que aparezca alguno.
 */
export async function cerrarAvisos(page: Page, espera = 0): Promise<void> {
  const avisos = page.locator('.aviso-ventana');
  if (espera) await avisos.first().waitFor({ state: 'visible', timeout: espera }).catch(() => undefined);
  for (let i = 0; i < 5 && (await avisos.count()) > 0; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await expect(avisos).toHaveCount(0, { timeout: 10000 });
}

/** Cierra la cuenta abierta para dejarla libre. */
export async function cerrarCuenta(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar cuenta' }).click();
  await expect(page.getByRole('region', { name: 'Datos de la cuenta' })).toBeHidden();
}

export const captura = (page: Page) => page.getByRole('region', { name: 'Registrar gestión' });
export const historial = (page: Page) => page.getByRole('region', { name: 'Historial de la cuenta' });

/** Elige el primer teléfono activo de la cuenta. */
export async function elegirTelefono(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Teléfonos' }).locator('button.boton-telefono:enabled').first().click();
}

/** En cada lista "Elige…" que esté vacía, elige la primera opción (lugar de pago, razón de mora, etc.). */
export async function llenarListas(zona: Locator): Promise<void> {
  const listas = zona.locator('select');
  for (let i = 0; i < (await listas.count()); i++) {
    const lista = listas.nth(i);
    if ((await lista.isVisible()) && (await lista.inputValue()) === '') await lista.selectOption({ index: 1 });
  }
}

/** Escribe el comentario y guarda; espera que aparezca en el historial. */
export async function guardarGestion(page: Page, comentario: string): Promise<void> {
  await captura(page).getByLabel('Comentario').fill(comentario);
  await captura(page).getByRole('button', { name: /Guardar gestión/ }).click();
  await expect(page.getByText('No se pudo completar')).toBeHidden();
  await expect(historial(page)).toContainText(comentario);
}

/** Guarda una gestión sin contacto ("No contesta") con el comentario dado. */
export async function guardarSinContacto(page: Page, comentario: string): Promise<void> {
  await elegirTelefono(page);
  await captura(page).getByRole('button', { name: 'No', exact: true }).click();
  await captura(page).getByRole('button', { name: 'No contesta', exact: true }).click();
  await guardarGestion(page, comentario);
}

/** Abre una pestaña del historial ("Gestiones", "Promesas", ...). */
export async function pestana(page: Page, nombre: string): Promise<void> {
  await historial(page).getByRole('tab', { name: new RegExp(`^${nombre}`) }).click();
}

/** Fecha local AAAA-MM-DD de dentro de N días (para los campos de fecha). */
export function fechaEnDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/**
 * En las ventanas de Cancelar promesa / Anular gestión: motivo y, si la pide (el gestor no tiene el permiso),
 * la clave del administrador. Regresa true si se pidió clave.
 */
export async function llenarAutorizacion(ventana: Locator, motivo: string, contrasena?: string): Promise<boolean> {
  await ventana.locator('textarea[name="motivo"]').fill(motivo);
  const usuario = ventana.locator('input[name="usuarioAutoriza"]');
  if ((await usuario.count()) === 0) return false;
  await usuario.fill(admin().usuario);
  await ventana.locator('input[name="contrasenaAutoriza"]').fill(contrasena ?? admin().contrasena);
  return true;
}

/** Cierra la sesión desde la barra de arriba. */
export async function cerrarSesion(page: Page): Promise<void> {
  await cerrarAvisos(page); // un aviso verde abierto tapa la barra de arriba
  const boton = page.getByRole('button', { name: 'Cerrar sesión' }).first();
  // Tras cerrar una ventana (p. ej. Editar empleado) con un aviso encima, la pantalla puede quedar marcada como
  // "oculta" para lectores de pantalla y el botón no se encuentra por su nombre: se recarga la página.
  if (!(await boton.waitFor({ timeout: 3000 }).then(() => true, () => false))) await page.reload();
  // Al cerrar, la sesión guardada de este usuario deja de servir (sesión única): se borra para no reutilizarla.
  const yo = await page.request.get('/api/sesion').then((r) => (r.ok() ? r.json() : null), () => null) as { usuario?: string } | null;
  await boton.click();
  await expect(page).toHaveURL(/\/acceso/);
  if (yo?.usuario) fs.rmSync(path.join(__dirname, '..', '.auth', `${yo.usuario.toUpperCase()}.json`), { force: true });
}

/** Escribe usuario y contraseña y da Entrar, SIN esperar a dónde llega. */
export async function intentarEntrar(page: Page, usuario: string, contrasena: string): Promise<void> {
  // El servidor acepta 10 inicios de sesión por minuto por computadora (protección contra robo de contraseñas).
  // Si se llega al límite, se espera un minuto y se reintenta, como lo haría una persona.
  for (let intento = 1; intento <= 3; intento++) {
    await page.goto('/acceso');
    await page.getByLabel('Usuario').fill(usuario);
    await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
    await page.getByRole('button', { name: 'Entrar' }).click();
    const limite = page.getByRole('alert').filter({ hasText: /Demasiados intentos/ });
    const resultado = await Promise.race([
      page.waitForURL((url) => !sinCarpeta(url.pathname).startsWith('/acceso'), { timeout: 15000 }).then(() => 'entro'),
      page.getByRole('alert').first().waitFor({ timeout: 15000 }).then(() => 'aviso'),
    ]).catch(() => 'nada');
    if (resultado === 'entro') {
      // Una sola sesión por usuario: la sesión guardada de este usuario (si había) ya no sirve.
      fs.rmSync(path.join(__dirname, '..', '.auth', `${usuario.toUpperCase()}.json`), { force: true });
      return;
    }
    if (resultado !== 'aviso' || !(await limite.isVisible())) return;
    await page.waitForTimeout(61_000);
  }
}

/** Elige una opción de una lista de Angular Material (mat-select) por su etiqueta. */
export async function elegirEnLista(page: Page, etiqueta: string, opcion: string | RegExp): Promise<void> {
  // Si la lista anterior todavía se está cerrando, se espera a que desaparezca: sus opciones se despegan al hacer clic.
  await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0, { timeout: 3000 }).catch(() => undefined);
  // .first(): mientras se cierra la lista anterior, su panel también lleva la etiqueta (el campo va primero).
  const lista = page.getByLabel(etiqueta, { exact: true }).first();
  const elegida = page.getByRole('option', { name: opcion }).first();
  await expect(lista).toBeVisible();
  try {
    await lista.click({ timeout: 4000 });
  } catch {
    // A veces la etiqueta de la lista queda encima y "se queda" con el clic: se abre por su disparador.
    await lista.locator('.mat-mdc-select-trigger').dispatchEvent('click');
  }
  if (!(await elegida.isVisible({ timeout: 3000 }).catch(() => false))) {
    // Último recurso: con el teclado (la lista enfocada + Alt+Flecha abajo la abre).
    await lista.focus();
    await page.keyboard.press('Alt+ArrowDown');
  }
  // 10/12/2026: si aún no se ve (la lista se abrió y cerró, o tardó en llenarse), se cierra y se vuelve a abrir.
  // 11/12/2026: antes de cada clic se mira si la lista YA está abierta (aria-expanded); el clic a ciegas a veces la CERRABA
  // y la prueba se quedaba esperando una opción que no se veía (campana-propia 6, ensayo 2).
  for (let intento = 0; intento < 4 && !(await elegida.isVisible({ timeout: 3000 }).catch(() => false)); intento++) {
    if ((await lista.getAttribute('aria-expanded')) === 'true') continue; // abierta: solo falta que se llene
    await lista.click({ timeout: 4000 }).catch(() => lista.locator('.mat-mdc-select-trigger').dispatchEvent('click'));
  }
  await elegida.click();
}

/** Elige la primera opción habilitada de una lista de Angular Material. */
export async function elegirPrimera(page: Page, etiqueta: string): Promise<void> {
  await page.getByLabel(etiqueta, { exact: true }).click();
  await page.locator('mat-option:not(.mdc-list-item--disabled)').first().click();
}

/** Aviso verde de "Listo" o rojo de error (los del lado derecho). */
export const avisoError = (page: Page) => page.getByText('No se pudo completar');

/** Campaña de la cuenta de prueba (el Administrador debe tenerla activa). */
// Base vieja: BANCO_AZTECA_LEGAL. Base nueva (UNO_CRM_ENSAYO): $env:E2E_CAMPANA = 'PRUEBAS E2E'.
export const CAMPANA_PRUEBA = process.env.E2E_CAMPANA ?? 'BANCO_AZTECA_LEGAL';

/**
 * El administrador puede entrar con otra campaña activa (p. ej. BANCO_AZTECA): lo cambia a la de la cuenta de prueba.
 * Solo afecta su sesión, no sus datos.
 */
export async function asegurarCampanaPrueba(page: Page, campana = CAMPANA_PRUEBA): Promise<void> {
  await page.goto('/administracion/cambiar-cartera');
  const fila = page.getByRole('row').filter({ has: page.getByRole('cell', { name: new RegExp(`^${campana}(\\s|$)`) }) });
  await expect(fila, `El administrador no tiene la campaña ${campana}`).toBeVisible();
  // La campaña en la que ya está dice "En uso" (deshabilitado); las demás, "Entrar".
  const boton = fila.getByRole('button', { name: /Entrar|En uso/ });
  const entrarBoton = fila.getByRole('button', { name: /Entrar/ });
  if ((await boton.innerText()).includes('Entrar') && (await entrarBoton.isEnabled())) {
    await entrarBoton.click();
    await expect(page.getByText(`Ahora estás en la cartera ${campana}.`)).toBeVisible();
  }
  await cerrarAvisos(page);
}

/** Entra como administrador y se pone en la campaña de la cuenta de prueba. */
export async function entrarComoAdminEnCampanaPrueba(page: Page): Promise<void> {
  await entrarComo(page, admin());
  await asegurarCampanaPrueba(page);
}

// ================================================================ Ayudas de las pruebas completas (09/12/2026)

/** Contraseña nueva que cumple las reglas (mayúscula, minúscula, número y carácter especial). */
export const contrasenaNueva = () => `Pw!${Date.now()}a`;

/** En la pantalla obligatoria de cambio de contraseña escribe una nueva y la guarda. Regresa la nueva. */
export async function cambiarContrasenaObligatoria(page: Page): Promise<string> {
  await expect(page).toHaveURL(/cambiar-contrasena/);
  const nueva = contrasenaNueva();
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(nueva);
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill(nueva);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page).not.toHaveURL(/cambiar-contrasena|acceso/);
  return nueva;
}

export interface EmpleadoPrueba { usuario: string; contrasena: string; nombre: string }

/**
 * El administrador da de alta un empleado de prueba "PLAYWRIGHT <paterno> PRUEBA" en la campaña de prueba
 * con el perfil dado, y regresa su usuario y contraseña YA CAMBIADA (entra una vez para cambiarla).
 * La limpieza borra a los empleados PLAYWRIGHT … PRUEBA.
 */
export async function crearEmpleadoPrueba(page: Page, paterno: string, perfil = 'Gestor'): Promise<EmpleadoPrueba> {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/alta-empleados');
  await page.getByLabel('Campañas', { exact: true }).click();
  await page.getByRole('option', { name: CAMPANA_PRUEBA, exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Nombre', { exact: true }).fill('PLAYWRIGHT');
  await page.getByLabel('Apellido paterno', { exact: true }).fill(paterno);
  await page.getByLabel('Apellido materno', { exact: true }).fill('PRUEBA');
  await elegirPrimera(page, 'Puesto');
  await elegirEnLista(page, 'Perfil de acceso', perfil);
  await elegirPrimera(page, 'Sexo');
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  const homonimo = page.getByRole('button', { name: /Es otra persona con el mismo nombre/ });
  if (await homonimo.isVisible({ timeout: 3000 }).catch(() => false)) await homonimo.click();

  const dlg = ventana(page, 'Empleado dado de alta');
  const codigos = dlg.locator('code');
  await expect(codigos).toHaveCount(2);
  const usuario = (await codigos.nth(0).innerText()).trim();
  const temporal = (await codigos.nth(1).innerText()).trim();
  await dlg.getByRole('button', { name: 'Entendido' }).click();

  // Primera entrada en otra ventana (no se pierde la sesión del administrador)
  const otra = await page.context().browser()!.newContext({ ignoreHTTPSErrors: true });
  const p2 = await otra.newPage();
  await intentarEntrar(p2, usuario, temporal);
  const contrasena = await cambiarContrasenaObligatoria(p2);
  await otra.close();
  return { usuario, contrasena, nombre: `PLAYWRIGHT ${paterno} PRUEBA` };
}

/** Entra con un empleado de prueba en una ventana NUEVA (sesión propia) y la regresa. */
export async function ventanaDe(page: Page, e: { usuario: string; contrasena: string }): Promise<Page> {
  const ctx = await page.context().browser()!.newContext({ ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  await intentarEntrar(p, e.usuario, e.contrasena);
  await expect(p).not.toHaveURL(/acceso|cambiar-contrasena/);
  await cerrarAvisos(p, 1500);
  await cerrarFlotantes(p);
  return p;
}

/** Encabezado que pone Angular en cada llamada a /api (sin él, el servidor rechaza lo que modifica: protección CSRF). */
export const CABECERA_CRM = { 'X-UnoContact-Crm': '1' };

/** Llama la API con la sesión de la página (sus cookies) y regresa el código HTTP. */
export async function codigoApi(page: Page, metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, datos?: unknown): Promise<number> {
  const r = await page.request.fetch(url, { method: metodo, data: datos, headers: CABECERA_CRM, failOnStatusCode: false });
  return r.status();
}

/** Llama la API con la sesión de la página y regresa el JSON. */
export async function jsonApi<T>(page: Page, metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, datos?: unknown): Promise<T> {
  const r = await page.request.fetch(url, { method: metodo, data: datos, headers: CABECERA_CRM });
  expect(r.ok(), `${metodo} ${url} respondió ${r.status()}: ${await r.text()}`).toBeTruthy();
  return (await r.json()) as T;
}

/** Espera la descarga que dispara `accion` y regresa su tamaño en bytes. */
export async function descargar(page: Page, accion: () => Promise<void>): Promise<{ nombre: string; bytes: number }> {
  const [d] = await Promise.all([page.waitForEvent('download'), accion()]);
  const ruta = await d.path();
  return { nombre: d.suggestedFilename(), bytes: ruta ? fs.statSync(ruta).size : 0 };
}
