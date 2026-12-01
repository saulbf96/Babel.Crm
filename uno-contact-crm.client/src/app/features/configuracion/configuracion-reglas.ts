/** Fila editable de una tabla de Configuración: lo que se está escribiendo + lo que hay guardado. */
export interface FilaEditable<T> {
  id: number;
  guardado: T;
}

/**
 * Junta la lista que regresa el servidor con lo que el usuario está editando: la fila recién
 * guardada (o eliminada) toma lo del servidor, y las DEMÁS filas con cambios sin guardar
 * conservan lo que el usuario escribió (antes se perdían al guardar otra fila).
 */
export function fusionarFilas<F extends FilaEditable<unknown>>(
  actuales: readonly F[],
  delServidor: readonly F[],
  cambiado: (f: F) => boolean,
  idGuardado: number | null,
): F[] {
  return delServidor.map((nueva) => {
    const actual = actuales.find((a) => a.id === nueva.id);
    return actual && actual.id !== idGuardado && cambiado(actual) ? { ...actual, guardado: nueva.guardado } : nueva;
  });
}

/** Minúsculas, sin acentos ni espacios de más: "  Comída " y "comida" cuentan como el mismo nombre. */
export function claveNombre(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Error a mostrar antes de guardar (null = se puede guardar). Revisa nombre vacío, repetido
 * (contra las otras filas guardadas) y, si aplica, minutos de 1 a 240.
 */
export function errorAntesDeGuardar(
  nombre: string,
  id: number | null,
  existentes: readonly { id: number; nombreGuardado: string }[],
  queEs: string,
  minutos?: number | null,
): string | null {
  const clave = claveNombre(nombre);
  if (!clave) return `Escribe el nombre ${queEs}.`;
  if (existentes.some((e) => e.id !== id && claveNombre(e.nombreGuardado) === clave)) {
    return `Ya existe "${nombre.trim()}". Si quieres cambiarle algo, edita el que ya está en la lista.`;
  }
  if (minutos !== undefined && (minutos === null || !Number.isInteger(Number(minutos)) || Number(minutos) < 1 || Number(minutos) > 240)) {
    return 'Los minutos permitidos deben ser de 1 a 240.';
  }
  return null;
}

