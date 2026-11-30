import { OpcionMenu } from '../core/sesion/sesion.models';

/** Sección del menú lateral: sin grupo (Inicio) o un grupo que se abre y se cierra. */
export interface SeccionMenu {
  grupo: string | null;
  opciones: OpcionMenu[];
}

/** Clave en el navegador donde se recuerda qué grupos dejó abiertos el usuario. */
export const CLAVE_MENU_ABIERTO = 'unocontact.menuAbierto';

/** Agrupa las opciones en el orden en que llegan (Inicio, Gestión, Herramientas, Administración…). */
export function agruparMenu(opciones: OpcionMenu[]): SeccionMenu[] {
  const secciones: SeccionMenu[] = [];
  for (const o of opciones) {
    const grupo = o.grupo ?? null;
    const ultima = secciones[secciones.length - 1];
    if (ultima && ultima.grupo === grupo) ultima.opciones.push(o);
    else secciones.push({ grupo, opciones: [o] });
  }
  return secciones;
}

/** Grupo al que pertenece la pantalla actual (para abrirlo solo y que no quede escondida). */
export function grupoDeRuta(opciones: OpcionMenu[], url: string): string | null {
  const ruta = url.split(/[?#]/)[0];
  const opcion = opciones
    .filter((o) => ruta === o.ruta || ruta.startsWith(o.ruta + '/'))
    .sort((a, b) => b.ruta.length - a.ruta.length)[0];
  return opcion?.grupo ?? null;
}

/** Grupos abiertos guardados; si no hay nada guardado (primera vez), null. */
export function leerAbiertos(almacen: Pick<Storage, 'getItem'> | null): Set<string> | null {
  try {
    const texto = almacen?.getItem(CLAVE_MENU_ABIERTO);
    if (!texto) return null;
    const lista = JSON.parse(texto);
    return Array.isArray(lista) ? new Set(lista.filter((x): x is string => typeof x === 'string')) : null;
  } catch {
    return null;
  }
}

export function guardarAbiertos(almacen: Pick<Storage, 'setItem'> | null, abiertos: Set<string>): void {
  try {
    almacen?.setItem(CLAVE_MENU_ABIERTO, JSON.stringify([...abiertos]));
  } catch {
    /* modo privado o sin espacio: no pasa nada, solo no se recuerda */
  }
}
