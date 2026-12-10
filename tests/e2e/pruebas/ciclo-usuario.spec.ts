import { test, expect, type Page } from '@playwright/test';
import {
  avisoError, CAMPANA_PRUEBA, cerrarAvisos, cerrarSesion, elegirEnLista, elegirPrimera, entrarComoAdminEnCampanaPrueba,
  intentarEntrar, ventana as ventanaPorTitulo,
} from './ayudantes';
import { guardarEstado, leerEstado, limpiarUnaVez } from './limpieza';

// GUARDA: la vida completa de un empleado de prueba, de principio a fin y en orden. La prueba crea TODO lo que usa:
//   empleado PLAYWRIGHT AUTOMATICO PRUEBA (perfil Gestor) y el perfil "PRUEBA PLAYWRIGHT".
// Nunca toca un usuario real. La limpieza los borra al empezar la siguiente corrida.
test.describe.configure({ mode: 'default' });

const NOMBRE = { nombre: 'PLAYWRIGHT', paterno: 'AUTOMATICO', materno: 'PRUEBA' };
const BUSCAR = 'PLAYWRIGHT AUTOMATICO';
const PERFIL = 'PRUEBA PLAYWRIGHT';
let { usuario, contrasena } = leerEstado('ciclo-usuario', { usuario: '', contrasena: '' });
const nueva = () => `Pw!${Date.now()}a`; // mayúscula, minúscula, número y carácter especial

test.beforeAll(() => limpiarUnaVez('ciclo-usuario'));

// ---------------------------------------------------------------- pasos que se repiten
async function cambiarContrasenaObligatoria(page: Page): Promise<void> {
  await expect(page).toHaveURL(/cambiar-contrasena/);
  contrasena = nueva();
  guardarEstado('ciclo-usuario', { usuario, contrasena });
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(contrasena);
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page).not.toHaveURL(/cambiar-contrasena|acceso/);
}

/** El empleado de prueba entra (siempre con usuario y contraseña: no se reutiliza sesión). */
async function entraEmpleado(page: Page): Promise<void> {
  await intentarEntrar(page, usuario, contrasena);
  await expect(page).not.toHaveURL(/acceso|cambiar-contrasena/);
  await cerrarAvisos(page, 1500);
}

/** Lee usuario y contraseña temporal de la ventana de credenciales y la cierra. */
async function leerCredenciales(page: Page): Promise<void> {
  const ventana = ventanaPorTitulo(page, /Empleado dado de alta|Restablecer contraseña/);
  const codigos = ventana.locator('code');
  await expect(codigos).toHaveCount(2);
  usuario = (await codigos.nth(0).innerText()).trim();
  contrasena = (await codigos.nth(1).innerText()).trim();
  guardarEstado('ciclo-usuario', { usuario, contrasena });
  await ventana.getByRole('button', { name: 'Entendido' }).click();
}

/** Admin: abre "Editar" del empleado de prueba en Consulta de empleados. */
async function editarEmpleado(page: Page): Promise<void> {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/empleados');
  await page.getByPlaceholder('Ej. blanco, supervisor, banco azteca').fill(BUSCAR);
  await page.getByRole('row').filter({ hasText: usuario }).getByRole('button', { name: /Editar/ }).click();
}

async function guardarEmpleado(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
  await expect(page.getByRole('button', { name: /Guardar cambios/ })).toBeHidden();
  await expect(avisoError(page)).toBeHidden();
  await cerrarAvisos(page, 1500);
}

/** Admin: abre Configuración > Perfiles. */
async function abrirPerfiles(page: Page) {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/configuracion');
  await page.getByRole('tab', { name: 'Perfiles' }).click();
  return page.getByRole('tabpanel', { name: 'Perfiles' });
}

/** Marca o desmarca un permiso dentro de su grupo ("Administración", "Gestión"...). */
async function permiso(page: Page, grupo: string, titulo: string): Promise<void> {
  // getByLabel también halla su menú abierto; por eso combobox. La opción se busca en el menú de ESTA lista
  // (el de la lista anterior puede seguir cerrándose) y se espera a que el menú se cierre antes de seguir.
  const lista = page.getByRole('combobox', { name: grupo, exact: true });
  await lista.click();
  const menu = page.getByRole('listbox', { name: grupo, exact: true });
  const opcion = menu.getByRole('option', { name: titulo, exact: true });
  const antes = await opcion.getAttribute('aria-selected');
  // Con el menú todavía abriéndose el clic a veces no cuenta: se revisa que la opción sí cambió y, si no, se repite.
  await expect(async () => {
    if ((await opcion.getAttribute('aria-selected')) === antes) await opcion.click();
    await expect(opcion).not.toHaveAttribute('aria-selected', antes ?? '', { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

/** Un horario de 1 hora que NO incluye la hora actual (para probar que no deja entrar). */
function horarioFuera(): { entrada: string; salida: string } {
  const h = new Date().getHours();
  const dos = (n: number) => String(n).padStart(2, '0');
  return h <= 19 ? { entrada: `${dos(h + 2)}:00`, salida: `${dos(h + 3)}:00` } : { entrada: '03:00', salida: '04:00' };
}

// ---------------------------------------------------------------- Alta y primera entrada
test('1. el administrador da de alta al empleado (perfil Gestor) y ve su usuario y contraseña temporal', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/alta-empleados');
  await expect(page.getByRole('heading', { name: 'Alta de empleados', level: 1 })).toBeVisible();

  await page.getByLabel('Campañas', { exact: true }).click();
  await page.getByRole('option', { name: CAMPANA_PRUEBA, exact: true }).click();
  await page.keyboard.press('Escape'); // con una sola campaña, esa es la principal
  await page.getByLabel('Nombre', { exact: true }).fill(NOMBRE.nombre);
  await page.getByLabel('Apellido paterno', { exact: true }).fill(NOMBRE.paterno);
  await page.getByLabel('Apellido materno', { exact: true }).fill(NOMBRE.materno);
  await elegirPrimera(page, 'Puesto');
  await elegirEnLista(page, 'Perfil de acceso', 'Gestor');
  await elegirPrimera(page, 'Sexo');
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
  await page.getByRole('button', { name: 'Dar de alta' }).click();

  // Si avisa que hay alguien con nombre parecido, es otra persona: darla de alta
  const homonimo = page.getByRole('button', { name: /Es otra persona con el mismo nombre/ });
  if (await homonimo.isVisible({ timeout: 3000 }).catch(() => false)) await homonimo.click();

  await leerCredenciales(page);
  expect(usuario).not.toBe('');
});

test('2. entra por primera vez: debe cambiar su contraseña; luego entra con la nueva', async ({ page }) => {
  await intentarEntrar(page, usuario, contrasena);
  await cambiarContrasenaObligatoria(page);
  await cerrarSesion(page);
  await entraEmpleado(page);
});

// ---------------------------------------------------------------- Usuario SIN permisos de administración
test('3. como gestor: ve Gestión pero no Administración, y no entra aunque escriba la dirección', async ({ page }) => {
  await entraEmpleado(page);
  await expect(page).toHaveURL(/gestion\/nueva/);
  await expect(page.getByRole('button', { name: 'Administración' })).toHaveCount(0);

  for (const [ruta, titulo] of [
    ['/administracion/usuarios', 'Usuarios'],
    ['/administracion/campanas', 'Campañas'],
    ['/administracion/configuracion', 'Configuración'],
    ['/administracion/alta-empleados', 'Alta de empleados'],
    ['/administracion/promesas', 'Promesas y negociaciones'],
  ] as const) {
    await page.goto(ruta);
    await expect(page).not.toHaveURL(new RegExp(ruta));
    await expect(page.getByRole('heading', { name: titulo, level: 1 })).toHaveCount(0);
  }
});

test('4. como gestor: usa la calculadora (7 + 8 = 15, × 2 = 30)', async ({ page }) => {
  await entraEmpleado(page);
  await page.getByRole('button', { name: 'Calculadora' }).click();
  const calc = page.getByRole('region', { name: 'Calculadora' });
  for (const tecla of ['Borrar todo', '7', 'Más', '8', 'Igual']) await calc.getByRole('button', { name: tecla, exact: true }).click();
  await expect(calc.locator('output')).toHaveText('15');
  for (const tecla of ['Por', '2', 'Igual']) await calc.getByRole('button', { name: tecla, exact: true }).click();
  await expect(calc.locator('output')).toHaveText('30');
  await calc.getByRole('button', { name: 'Cerrar calculadora' }).click();
  await expect(calc).toHaveCount(0);
});

test('5. como gestor: escribe una nota, sale, vuelve a entrar y la nota sigue ahí', async ({ page }) => {
  const texto = `Nota de prueba ${Date.now()}`;
  await entraEmpleado(page);
  await page.getByRole('button', { name: 'Notas' }).click();
  const nota = page.getByRole('region', { name: 'Nota rápida' });
  await nota.getByRole('textbox', { name: 'Texto de la nota' }).fill(texto);
  await page.waitForTimeout(3000); // se guarda sola a los pocos segundos
  await nota.getByRole('button', { name: 'Cerrar nota' }).click();
  await cerrarSesion(page);

  await entraEmpleado(page);
  if ((await page.getByRole('region', { name: 'Nota rápida' }).count()) === 0) await page.getByRole('button', { name: 'Notas' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto de la nota' })).toHaveValue(texto);
  await page.getByRole('button', { name: 'Cerrar nota' }).click();
});

test('6. cerrar sesión: ya no entra a Gestión sin volver a iniciar sesión', async ({ page }) => {
  await entraEmpleado(page);
  await cerrarSesion(page);
  await page.goto('/gestion/nueva');
  await expect(page).toHaveURL(/\/acceso/);
});

// ---------------------------------------------------------------- Bloqueo y recuperación de contraseña
test('7. con 3 contraseñas equivocadas se bloquea y ni con la buena entra', async ({ page }) => {
  for (let i = 1; i <= 3; i++) {
    await intentarEntrar(page, usuario, `Equivocada${i}!`);
    await expect(page.getByRole('alert')).toBeVisible();
  }
  await expect(page.getByRole('alert')).toContainText(/bloque/i);
  await intentarEntrar(page, usuario, contrasena);
  await expect(page.getByRole('alert')).toContainText(/bloque/i);
  await expect(page).toHaveURL(/\/acceso/);
});

test('8. el administrador lo desbloquea y le restablece la contraseña (recuperación)', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/usuarios');
  await page.getByPlaceholder('Usuario, nombre, puesto o campaña').fill(usuario);
  const fila = page.getByRole('row').filter({ hasText: usuario });
  await fila.getByRole('button', { name: /Desbloquear/ }).click();
  await expect(page.getByText(`${usuario} desbloqueado.`)).toBeVisible();
  await cerrarAvisos(page);

  await fila.getByRole('button', { name: /Restablecer contraseña/ }).click();
  await ventanaPorTitulo(page, 'Restablecer contraseña').getByRole('button', { name: 'Restablecer' }).click();
  await leerCredenciales(page);
});

test('9. entra con la contraseña temporal y la cambia; la temporal ya no sirve', async ({ page }) => {
  const temporal = contrasena;
  await intentarEntrar(page, usuario, temporal);
  await cambiarContrasenaObligatoria(page);
  await cerrarSesion(page);
  await intentarEntrar(page, usuario, temporal);
  await expect(page).toHaveURL(/\/acceso/);
  await expect(page.getByRole('alert')).toBeVisible();
});

test('10. el administrador lo bloquea a mano: no entra; lo desbloquea: entra', async ({ page, browser }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/usuarios');
  await page.getByPlaceholder('Usuario, nombre, puesto o campaña').fill(usuario);
  const fila = page.getByRole('row').filter({ hasText: usuario });
  await fila.getByRole('button', { name: /Bloquear/ }).click();
  await expect(page.getByText(`${usuario} bloqueado.`)).toBeVisible();
  await cerrarAvisos(page);

  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await intentarEntrar(empleado, usuario, contrasena);
  await expect(empleado.getByRole('alert')).toContainText(/bloque/i);

  await fila.getByRole('button', { name: /Desbloquear/ }).click();
  await expect(page.getByText(`${usuario} desbloqueado.`)).toBeVisible();
  await entraEmpleado(empleado);
  await empleado.close();
});

// ---------------------------------------------------------------- Poner y quitar permisos
test('11. el administrador crea un perfil con permiso de Usuarios y se lo pone: el empleado ya entra a Usuarios', async ({ page, browser }) => {
  const panel = await abrirPerfiles(page);
  await panel.getByRole('button', { name: /Nuevo perfil/ }).click();
  await panel.getByRole('textbox', { name: 'Nombre del perfil' }).fill(PERFIL);
  await panel.getByRole('textbox', { name: 'Descripción' }).fill('Perfil temporal de las pruebas automáticas');
  await permiso(page, 'Gestión', 'Gestión');
  await permiso(page, 'Administración', 'Usuarios');
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(panel.getByRole('row').filter({ hasText: PERFIL })).toHaveCount(1);
  await expect(avisoError(page)).toBeHidden();

  await editarEmpleado(page);
  await elegirEnLista(page, 'Perfil de acceso', PERFIL);
  await guardarEmpleado(page);

  // Los permisos se aplican al volver a entrar
  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entraEmpleado(empleado);
  await expect(empleado.getByRole('button', { name: 'Administración' })).toBeVisible();
  await empleado.goto('/administracion/usuarios');
  await expect(empleado.getByRole('heading', { name: 'Usuarios', level: 1 })).toBeVisible();
  // ...pero solo eso: Campañas no
  await empleado.goto('/administracion/campanas');
  await expect(empleado.getByRole('heading', { name: 'Campañas', level: 1 })).toHaveCount(0);
  await empleado.close();
});

test('12. el administrador le quita el permiso de Usuarios: el empleado ya no entra', async ({ page, browser }) => {
  const panel = await abrirPerfiles(page);
  await panel.getByRole('row').filter({ hasText: PERFIL }).getByRole('button', { name: /Editar/ }).click();
  await permiso(page, 'Administración', 'Usuarios');
  await panel.getByRole('button', { name: /Guardar/ }).click();
  await expect(avisoError(page)).toBeHidden();

  const empleado = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await entraEmpleado(empleado);
  await empleado.goto('/administracion/usuarios');
  await expect(empleado.getByRole('heading', { name: 'Usuarios', level: 1 })).toHaveCount(0);
  await empleado.close();
});

test('13. lo regresa a Gestor y borra el perfil de prueba', async ({ page }) => {
  await editarEmpleado(page);
  await elegirEnLista(page, 'Perfil de acceso', 'Gestor');
  await guardarEmpleado(page);

  const panel = await abrirPerfiles(page);
  const fila = panel.getByRole('row').filter({ hasText: PERFIL });
  await fila.getByRole('button', { name: `Eliminar ${PERFIL}` }).click();
  await fila.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(panel.getByRole('row').filter({ hasText: PERFIL })).toHaveCount(0);
});

// ---------------------------------------------------------------- Horario de acceso
test('14. con un horario que no incluye la hora actual no lo deja entrar; sin restricción sí', async ({ page }) => {
  const { entrada, salida } = horarioFuera();
  await editarEmpleado(page);
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).uncheck();
  await page.getByLabel('Hora de entrada', { exact: true }).fill(entrada);
  await page.getByLabel('Hora de salida', { exact: true }).fill(salida);
  await guardarEmpleado(page);
  await cerrarSesion(page);

  await intentarEntrar(page, usuario, contrasena);
  await expect(page.getByRole('alert')).toContainText('fuera de tu horario');

  await editarEmpleado(page);
  await page.getByRole('checkbox', { name: 'Sin restricción de horario' }).check();
  await guardarEmpleado(page);
  await cerrarSesion(page);
  await entraEmpleado(page);
});

// ---------------------------------------------------------------- Asignación, baja y reactivación
test('15. aparece en Asignación de cartera', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/asignar-personal');
  await page.getByPlaceholder('Ej. nombre, usuario, puesto o campaña').fill(usuario);
  await expect(page.getByRole('row').filter({ hasText: usuario })).toBeVisible();
});

test('16. el administrador lo da de baja y ya no puede entrar', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/bajas');
  await page.getByPlaceholder('Ej. blanco, supervisor, faltas').fill(BUSCAR);
  await page.getByRole('row').filter({ hasText: BUSCAR }).getByRole('button', { name: /Dar de baja/ }).click();
  await elegirPrimera(page, 'Causa de la baja');
  await page.getByLabel('Comentario', { exact: true }).fill('Prueba Playwright: baja automática de prueba');
  await page.getByRole('button', { name: 'Sí, dar de baja' }).click();
  await expect(page.getByText(/quedó dado de baja/)).toBeVisible();
  await cerrarSesion(page);

  await intentarEntrar(page, usuario, contrasena);
  await expect(page).toHaveURL(/\/acceso/);
  await expect(page.getByRole('alert')).toBeVisible();
});

test('17. el administrador lo reactiva y al entrar debe cambiar su contraseña', async ({ page }) => {
  await entrarComoAdminEnCampanaPrueba(page);
  await page.goto('/administracion/bajas');
  await page.locator('mat-button-toggle', { hasText: 'Todos' }).click();
  await page.getByPlaceholder('Ej. blanco, supervisor, faltas').fill(BUSCAR);
  await page.getByRole('row').filter({ hasText: BUSCAR }).getByRole('button', { name: /Reactivar/ }).click();
  await page.getByLabel('Comentario', { exact: true }).fill('Prueba Playwright: reactivación automática');
  await page.getByRole('button', { name: 'Sí, reactivar' }).click();
  await expect(page.getByText(/reactivado/)).toBeVisible();
  await cerrarSesion(page);

  await intentarEntrar(page, usuario, contrasena);
  await cambiarContrasenaObligatoria(page);
});
