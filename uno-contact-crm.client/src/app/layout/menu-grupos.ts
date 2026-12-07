import { OpcionMenu } from '../core/sesion/sesion.models';

/** Sección del menú lateral: sin grupo (Inicio) o un grupo que se abre y se cierra. */
export interface SeccionMenu {
  grupo: string | null;
  opciones: OpcionMenu[];
}

/** Clave en el navegador donde se recuerda qué grupos dejó abiertos el usuario. */
export const CLAVE_MENU_ABIERTO = 'unocontact.menuAbierto';

/** Quien tiene Gestión entra directo ahí y no usa Inicio (03/12/2026). */
export function sinInicio(opciones: OpcionMenu[]): OpcionMenu[] {
  return opciones.some((o) => o.clave === 'gestion-nueva') ? opciones.filter((o) => o.clave !== 'inicio') : opciones;
}

/**
 * Agrupa las opciones en el orden en que llegan (Inicio, Gestión, Herramientas, Administración…).
 * Si el grupo solo tiene una opción que se llama igual (Gestión), va suelta para no repetir el nombre.
 */
export function agruparMenu(opciones: OpcionMenu[]): SeccionMenu[] {
  const secciones: SeccionMenu[] = [];
  for (const o of opciones) {
    const grupo = o.grupo ?? null;
    const ultima = secciones[secciones.length - 1];
    if (ultima && ultima.grupo === grupo) ultima.opciones.push(o);
    else secciones.push({ grupo, opciones: [o] });
  }
  return secciones.map((s) =>
    s.opciones.length === 1 && s.opciones[0].titulo === s.grupo
      ? { grupo: null, opciones: [{ ...s.opciones[0], grupo: undefined }] }
      : s,
  );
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

// ---------------- Opciones que se juntan en una sola (01/12/2026) ----------------
// Menos opciones en el menú: cada grupo es UNA opción y dentro hay pestañas. Los permisos no cambian
// (siguen siendo uno por pantalla); solo salen las pestañas que el perfil permite.
export interface PestanaFusion {
  clave: string;
  titulo: string;
}

export interface Fusion {
  titulo: string;
  icono: string;
  pestanas: PestanaFusion[];
}

export const FUSIONES: Fusion[] = [
  {
    titulo: 'Empleados',
    icono: 'badge',
    pestanas: [
      { clave: 'empleados', titulo: 'Consulta' },
      { clave: 'alta-empleados', titulo: 'Alta' },
      { clave: 'bajas', titulo: 'Bajas' },
    ],
  },
  {
    titulo: 'Carteras',
    icono: 'assignment_ind',
    pestanas: [
      { clave: 'asignar-personal', titulo: 'Asignación de cartera' },
      { clave: 'cambiar-cartera', titulo: 'Cambio de cartera' },
    ],
  },
  {
    titulo: 'Campañas',
    icono: 'campaign',
    pestanas: [
      { clave: 'campanas', titulo: 'Campañas' },
      { clave: 'carga-asignaciones', titulo: 'Carga de asignaciones' },
    ],
  },
];

/** Junta en una sola opción las pantallas de cada fusión que el usuario tenga (en el lugar de la primera). */
export function fusionarMenu(opciones: OpcionMenu[], fusiones: Fusion[] = FUSIONES): OpcionMenu[] {
  const resultado = [...opciones];
  for (const f of fusiones) {
    const claves = f.pestanas.map((p) => p.clave);
    const presentes = claves.map((c) => resultado.find((o) => o.clave === c)).filter((o): o is OpcionMenu => !!o);
    if (presentes.length === 0) continue;
    const i = resultado.indexOf(presentes[0]);
    const junta: OpcionMenu = {
      clave: `grupo:${f.titulo}`,
      titulo: f.titulo,
      icono: f.icono,
      ruta: presentes[0].ruta,
      grupo: presentes[0].grupo,
      rutas: presentes.map((o) => o.ruta),
    };
    resultado.splice(i, 1, junta);
    for (const o of presentes.slice(1)) resultado.splice(resultado.indexOf(o), 1);
  }
  return resultado;
}

/** Pestañas a mostrar arriba de la pantalla actual (null si no es parte de una fusión o solo tiene una). */
export function pestanasDeRuta(
  opciones: OpcionMenu[],
  url: string,
  fusiones: Fusion[] = FUSIONES,
): { titulo: string; ruta: string }[] | null {
  const ruta = url.split(/[?#]/)[0];
  for (const f of fusiones) {
    const disponibles = f.pestanas
      .map((p) => ({ p, o: opciones.find((o) => o.clave === p.clave) }))
      .filter((x): x is { p: PestanaFusion; o: OpcionMenu } => !!x.o);
    if (disponibles.some((x) => ruta === x.o.ruta || ruta.startsWith(x.o.ruta + '/'))) {
      return disponibles.length > 1 ? disponibles.map((x) => ({ titulo: x.p.titulo, ruta: x.o.ruta })) : null;
    }
  }
  return null;
}

