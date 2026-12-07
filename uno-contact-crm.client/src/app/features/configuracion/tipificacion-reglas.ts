/** Reglas puras del editor de tipificación (Configuración), separadas para poder probarlas. */

import { Pedir, ReglaPromesa, TipoCampo, TipoGestion } from '../../core/gestion/gestion.models';
import { Contacto, nombreBonito, opcionesDe, rutaDe } from '../gestion/gestion-reglas';
import { PAGOS_MAXIMOS, capturaDe } from '../gestion/negociacion-reglas';

/** Los mismos límites que valida el servidor (ArbolTipificacion.cs y Tipificacion.cs). */
export const NIVELES_MAXIMOS = 10;
export const PREGUNTAS_MAXIMAS = 15;
export const DESCUENTO_MAXIMO = 99.99;

export const TIPOS_CAMPO: { valor: TipoCampo; texto: string }[] = [
  { valor: 'TEXTO', texto: 'Texto' },
  { valor: 'LISTA', texto: 'Lista de opciones' },
  { valor: 'SINO', texto: 'Sí o no' },
  { valor: 'NUMERO', texto: 'Número' },
  { valor: 'DINERO', texto: 'Dinero' },
  { valor: 'FECHA', texto: 'Fecha' },
];

export const PEDIR: { valor: Pedir; texto: string }[] = [
  { valor: 'NO', texto: 'No se pide' },
  { valor: 'OPCIONAL', texto: 'Opcional' },
  { valor: 'OBLIGATORIO', texto: 'Obligatorio' },
];

export const contactoDe = (t: TipoGestion): Contacto => (t.contacto === 'NO' ? 'no' : 'si');
const hijosDe = (id: number, tipos: readonly TipoGestion[]) => tipos.filter((t) => t.idPadre === id);
const hermanosDe = (t: TipoGestion, tipos: readonly TipoGestion[]) => opcionesDe(t.idPadre ?? null, contactoDe(t), tipos);

export interface Fila {
  opcion: TipoGestion;
  nivel: number;
  adentro: number;
  primera: boolean;
  ultima: boolean;
}

/** Renglones del árbol como carpetas: lo de adentro solo sale si la carpeta está abierta. */
export function filasDe(tipos: readonly TipoGestion[], contacto: Contacto, abiertas: ReadonlySet<number>, idPadre: number | null = null, nivel = 0): Fila[] {
  return opcionesDe(idPadre, contacto, tipos).flatMap((opcion, i, todas) => [
    { opcion, nivel, adentro: hijosDe(opcion.idTipoGestion, tipos).length, primera: i === 0, ultima: i === todas.length - 1 },
    ...(abiertas.has(opcion.idTipoGestion) ? filasDe(tipos, contacto, abiertas, opcion.idTipoGestion, nivel + 1) : []),
  ]);
}

/** Sube (-1) o baja (+1) una opción entre las de su mismo nivel. */
export function mover(tipos: readonly TipoGestion[], opcion: TipoGestion, direccion: -1 | 1): TipoGestion[] {
  const hermanos = hermanosDe(opcion, tipos);
  const otra = hermanos[hermanos.findIndex((h) => h.idTipoGestion === opcion.idTipoGestion) + direccion];
  if (!otra) return [...tipos];
  return tipos.map((t) => (t.idTipoGestion === opcion.idTipoGestion ? otra : t.idTipoGestion === otra.idTipoGestion ? opcion : t));
}

/** La opción y todo lo que tiene adentro. */
export function conLoDeAdentro(id: number, tipos: readonly TipoGestion[]): Set<number> {
  const ids = new Set([id]);
  for (let antes = 0; antes !== ids.size; ) {
    antes = ids.size;
    for (const t of tipos) if (t.idPadre != null && ids.has(t.idPadre)) ids.add(t.idTipoGestion);
  }
  return ids;
}

export function quitar(tipos: readonly TipoGestion[], id: number): TipoGestion[] {
  const fuera = conLoDeAdentro(id, tipos);
  return tipos.filter((t) => !fuera.has(t.idTipoGestion));
}

/** Pone la opción nueva o cambiada. Si cambió de lugar, queda al final. La que recibe opciones ya solo abre el siguiente nivel. */
export function poner(tipos: readonly TipoGestion[], opcion: TipoGestion): TipoGestion[] {
  const anterior = tipos.find((t) => t.idTipoGestion === opcion.idTipoGestion);
  const mismoLugar = anterior && (anterior.idPadre ?? null) === (opcion.idPadre ?? null);
  const lista = mismoLugar
    ? tipos.map((t) => (t === anterior ? opcion : t))
    : [...tipos.filter((t) => t !== anterior), opcion];
  return lista.map((t) =>
    t.idTipoGestion === opcion.idPadre ? { ...t, accion: 'COMENTARIO', regla: null, campos: null, idCalificacion: null, calificacion: null } : t,
  );
}

/** Carpetas en las que se puede poner la opción (no dentro de sí misma). null = primer nivel. */
export function lugaresPara(opcion: TipoGestion, tipos: readonly TipoGestion[]): { id: number | null; texto: string }[] {
  const propias = conLoDeAdentro(opcion.idTipoGestion, tipos);
  const carpetas = tipos.filter(
    (t) =>
      contactoDe(t) === contactoDe(opcion) &&
      !propias.has(t.idTipoGestion) &&
      (t.idTipoGestion === opcion.idPadre || hijosDe(t.idTipoGestion, tipos).length > 0),
  );
  return [
    { id: null, texto: 'Primer nivel' },
    ...carpetas
      .map((t) => ({ id: t.idTipoGestion, texto: rutaDe(t, tipos).map((x) => nombreBonito(x.nombre)).join(' › ') }))
      .sort((a, b) => a.texto.localeCompare(b.texto)),
  ];
}

/** ¿Pierde algo al ponerle opciones adentro? ('' = nada). */
export function avisoAlAbrir(padre: TipoGestion | undefined): string {
  if (!padre) return '';
  const pierde = [
    padre.accion === 'PROMESA' ? 'la promesa' : padre.accion === 'PAGO' ? 'el pago' : '',
    padre.campos?.length ? 'sus preguntas' : '',
  ].filter(Boolean);
  if (!pierde.length) return '';
  return `“${nombreBonito(padre.nombre)}” ya no pedirá ${pierde.join(' ni ')}: ponlo en las opciones de adentro.`;
}

/** Error de la opción antes de ponerla en el árbol (null = está bien). */
export function errorOpcion(o: TipoGestion, tipos: readonly TipoGestion[]): string | null {
  const nombre = o.nombre.trim().toUpperCase();
  if (!nombre) return 'Escribe el nombre.';
  if (hermanosDe(o, tipos).some((t) => t.idTipoGestion !== o.idTipoGestion && t.nombre.trim().toUpperCase() === nombre))
    return `Ya hay otra opción “${nombreBonito(nombre)}” en el mismo lugar.`;
  const carpeta = hijosDe(o.idTipoGestion, tipos).length > 0;
  if (rutaDe(o, tipos).length + (carpeta ? profundidad(o.idTipoGestion, tipos) : 0) > NIVELES_MAXIMOS)
    return `El árbol puede tener hasta ${NIVELES_MAXIMOS} niveles.`;
  if (carpeta) return null;
  return (o.accion === 'PROMESA' && o.regla ? errorRegla(o.regla) : null) ?? errorPreguntas(o);
}

const profundidad = (id: number, tipos: readonly TipoGestion[]): number =>
  Math.max(0, ...hijosDe(id, tipos).map((h) => 1 + profundidad(h.idTipoGestion, tipos)));

function errorRegla(r: ReglaPromesa): string | null {
  const entero = (n: number | null) => Number.isInteger(n) && n! >= 1 && n! <= PAGOS_MAXIMOS;
  if (!entero(r.pagosMinimo) || !entero(r.pagosMaximo)) return `Los pagos deben ser de 1 a ${PAGOS_MAXIMOS}.`;
  if (r.pagosMinimo > r.pagosMaximo) return 'El mínimo de pagos no puede pasar del máximo.';
  if (aceptaVarios(r) && !r.frecuencias.length) return 'Elige cada cuándo puede pagar.';
  const d = r.descuentoMaximo;
  if (r.calculo === 'SALDO' && (d === null || d < 0 || d > DESCUENTO_MAXIMO || Number(d.toFixed(2)) !== d))
    return `El descuento máximo debe ser de 0 a ${DESCUENTO_MAXIMO} %.`;
  return null;
}

function errorPreguntas(o: TipoGestion): string | null {
  const vistas = new Set<string>();
  for (const c of o.campos ?? []) {
    const etiqueta = c.etiqueta.trim();
    if (!etiqueta) return 'Escribe el texto de cada pregunta o quítala.';
    if (vistas.has(etiqueta.toUpperCase())) return `La pregunta “${etiqueta}” está dos veces.`;
    vistas.add(etiqueta.toUpperCase());
    if (c.tipo === 'LISTA' && !c.opciones?.some((x) => x.trim())) return `Escribe las opciones de “${etiqueta}”.`;
  }
  return null;
}

/** ¿La regla puede dar más de un pago? (entonces importa cada cuándo). */
export const aceptaVarios = (r: ReglaPromesa) => r.pagosMaximo > 1 || r.inicial !== 'NO';

/** Quita lo que no aplica, para guardar solo lo que se ve. */
export function limpiar(o: TipoGestion): TipoGestion {
  const r = o.accion === 'PROMESA' ? o.regla : null;
  return {
    ...o,
    nombre: o.nombre.trim().toUpperCase(),
    regla: r ? { ...r, frecuencias: aceptaVarios(r) ? r.frecuencias : [], descuentoMaximo: r.calculo === 'SALDO' ? r.descuentoMaximo : 0 } : null,
    campos: o.campos?.length
      ? o.campos.map((c) => ({
          ...c,
          etiqueta: c.etiqueta.trim(),
          opciones: c.tipo === 'LISTA' ? [...new Set((c.opciones ?? []).map((x) => x.trim()).filter(Boolean))] : null,
        }))
      : null,
  };
}

/** Qué le pide al gestor la opción, en el orden en que sale (vista previa). */
export function quePide(o: TipoGestion): string[] {
  const opcional = (texto: string, pedir: Pedir) => (pedir === 'NO' ? [] : [pedir === 'OPCIONAL' ? `${texto} (opcional)` : texto]);
  const pide: string[] = [];
  const r = o.regla;
  if (o.accion === 'PAGO') pide.push('Monto', 'Día en que pagó', 'Medio de pago');
  if (o.accion === 'PROMESA' && r) {
    const captura = capturaDe(r);
    if (captura === 'UNICO') pide.push('Monto', 'Fecha de pago');
    if (captura === 'SALDO') pide.push('Fecha de pago (el monto es lo que debe)');
    if (captura === 'FIJOS')
      pide.push(...opcional('Pago inicial', r.inicial), 'Fecha del primer pago', 'Monto de cada pago', 'Cada cuándo paga', 'Cuántos pagos');
    if (captura === 'NEGOCIAR') pide.push(r.descuentoMaximo > 0 ? `Descuento de hasta ${r.descuentoMaximo} % y pagos (ventana Negociar)` : 'Pagos (ventana Negociar)');
    pide.push(...opcional('Dónde va a pagar', r.lugarPago), ...opcional('Razón de mora', r.razonMora), ...opcional('Fuente de ingreso', r.fuenteIngreso));
  }
  return [...pide, ...(o.campos ?? []).map((c) => (c.obligatorio ? c.etiqueta : `${c.etiqueta} (opcional)`)), 'Comentario (se escribe solo)'];
}
