/** Reglas puras del diálogo Campañas → Resultados (#7), separadas para poder probarlas. */

export type Grupo = 'TITULAR' | 'TERCERO' | 'NO';
export const GRUPOS: { clave: Grupo; titulo: string }[] = [
  { clave: 'TITULAR', titulo: 'Sí, con el titular' },
  { clave: 'TERCERO', titulo: 'Sí, con otra persona' },
  { clave: 'NO', titulo: 'No hubo contacto' },
];

export interface ItemResultado {
  id: number;
  nombre: string;
  grupo: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  calificacion: string | null;
  esPropio: boolean;
  incluido: boolean;
}

/** Mueve un resultado una posición arriba (-1) o abajo (+1) dentro de su grupo. */
export function mover(lista: readonly ItemResultado[], id: number, direccion: -1 | 1): ItemResultado[] {
  const copia = [...lista];
  const i = copia.findIndex((x) => x.id === id);
  if (i < 0) return copia;
  const grupo = copia[i].grupo;
  // Siguiente/anterior del MISMO grupo.
  let j = i + direccion;
  while (j >= 0 && j < copia.length && copia[j].grupo !== grupo) j += direccion;
  if (j < 0 || j >= copia.length) return copia;
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}

/** Lo que se manda a guardar: los incluidos con su orden (1, 2, 3…) dentro de su grupo. */
export function elegidos(lista: readonly ItemResultado[]): { idTipoGestion: number; orden: number }[] {
  const contador: Record<string, number> = {};
  return lista
    .filter((x) => x.incluido)
    .map((x) => ({ idTipoGestion: x.id, orden: (contador[x.grupo] = (contador[x.grupo] ?? 0) + 1) }));
}

/** Error antes de guardar una lista propia (null = bien): al menos uno en cada grupo. */
export function errorLista(lista: readonly ItemResultado[]): string | null {
  const faltan = GRUPOS.filter((g) => !lista.some((x) => x.grupo === g.clave && x.incluido)).map((g) => `"${g.titulo}"`);
  if (faltan.length === 0) return null;
  return `Elige al menos un resultado en ${faltan.join(', ')}. Si no, el gestor se quedaría sin opciones ahí.`;
}
