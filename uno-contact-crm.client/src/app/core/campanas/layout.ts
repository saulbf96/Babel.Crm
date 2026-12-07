import { AnalisisArchivo, CampoLayout, ColumnaAnalizada, Destino } from './campanas.models';

/** Cómo quedó una columna al comparar el layout con un archivo leído. */
export type EstadoColumna = 'nueva' | 'no-viene' | null;

/** Renglón del editor de layout: el campo + lo que se vio en el archivo (si se leyó uno). */
export interface FilaLayout extends CampoLayout {
  estado: EstadoColumna;
  vacios: number | null;
  ejemplos: string[];
}

/** Destinos que solo puede tener una columna. */
const UNICOS: Destino[] = ['LLAVE', 'NOMBRE', 'SALDO'];

const clave = (columna: string) => columna.trim().toUpperCase();

function desdeColumna(c: ColumnaAnalizada, destino: Destino, estado: EstadoColumna): FilaLayout {
  return {
    orden: 0,
    columna: c.columna,
    etiqueta: c.columna,
    tipoDato: c.tipoSugerido,
    destino,
    obligatorio: destino === 'LLAVE',
    // Ninguna se marca para el gestor al inicio: cada campaña elige qué ve (decisión del usuario 30/11/2026).
    visibleGestor: false,
    estado,
    vacios: c.porcentajeVacios,
    ejemplos: c.ejemplos,
  };
}

export function desdeCampos(campos: CampoLayout[]): FilaLayout[] {
  return campos.map((c) => ({ ...c, estado: null, vacios: null, ejemplos: [] }));
}

/** Layout nuevo a partir del archivo: todo lo que propuso el análisis. */
export function desdeAnalisis(analisis: AnalisisArchivo): FilaLayout[] {
  return numerar(analisis.columnas.map((c) => desdeColumna(c, c.destinoSugerido, null)));
}

/**
 * Editar con archivo: las columnas que ya están conservan su configuración; las que trae el archivo
 * y no están se agregan al final como "nueva"; las del layout que no vienen se marcan "no-viene"
 * (el usuario decide si las quita). Un destino único ya ocupado (cuenta, nombre, saldo) no se repite.
 */
export function combinar(actual: FilaLayout[], analisis: AnalisisArchivo): FilaLayout[] {
  const enArchivo = new Map(analisis.columnas.map((c) => [clave(c.columna), c]));
  const enLayout = new Set(actual.map((f) => clave(f.columna)));
  const ocupados = new Set(actual.map((f) => f.destino).filter((d) => UNICOS.includes(d)));

  const existentes = actual.map<FilaLayout>((f) => {
    const c = enArchivo.get(clave(f.columna));
    return c
      ? { ...f, estado: null, vacios: c.porcentajeVacios, ejemplos: c.ejemplos }
      : { ...f, estado: 'no-viene', vacios: null, ejemplos: [] };
  });

  const nuevas = analisis.columnas
    .filter((c) => !enLayout.has(clave(c.columna)))
    .map((c) => {
      let destino = c.destinoSugerido;
      if (UNICOS.includes(destino)) {
        if (ocupados.has(destino)) destino = 'ADICIONAL';
        else ocupados.add(destino);
      }
      return desdeColumna(c, destino, 'nueva');
    });

  return numerar([...existentes, ...nuevas]);
}

export function numerar<T extends CampoLayout>(filas: T[]): T[] {
  return filas.map((f, i) => ({ ...f, orden: i + 1 }));
}

/** Lo que se manda a guardar (sin los datos del archivo). */
export function aCampos(filas: FilaLayout[]): CampoLayout[] {
  return numerar(filas).map(({ orden, columna, etiqueta, tipoDato, destino, obligatorio, visibleGestor }) => ({
    orden,
    columna: columna.trim(),
    etiqueta: (etiqueta || columna).trim(),
    tipoDato,
    destino,
    obligatorio: obligatorio || destino === 'LLAVE',
    visibleGestor: destino !== 'IGNORAR' && visibleGestor,
  }));
}

/** Mismas reglas que el servidor (ReglasLayout), para avisar antes de guardar. */
export function validarLayout(filas: CampoLayout[]): string[] {
  const errores: string[] = [];
  if (filas.length === 0) return ['Agrega al menos una columna.'];

  if (filas.some((f) => !f.columna.trim())) errores.push('Hay columnas sin nombre.');

  const vistas = new Map<string, number>();
  for (const f of filas) {
    const k = clave(f.columna);
    if (k) vistas.set(k, (vistas.get(k) ?? 0) + 1);
  }
  const repetidas = [...vistas].filter(([, n]) => n > 1).map(([k]) => k);
  if (repetidas.length) errores.push(`Columnas repetidas: ${repetidas.join(', ')}.`);

  const llaves = filas.filter((f) => f.destino === 'LLAVE');
  if (llaves.length !== 1) errores.push('Marca una sola columna como número de cuenta.');
  else if (llaves[0].tipoDato !== 'TEXTO' && llaves[0].tipoDato !== 'ENTERO')
    errores.push('El número de cuenta debe ser texto o entero.');

  const nombres = filas.filter((f) => f.destino === 'NOMBRE');
  if (nombres.length > 1) errores.push('Solo una columna puede ser el nombre del cliente.');
  if (nombres.some((f) => f.tipoDato !== 'TEXTO')) errores.push('El nombre del cliente debe ser texto.');

  const saldos = filas.filter((f) => f.destino === 'SALDO');
  if (saldos.length > 1) errores.push('Solo una columna puede ser el saldo.');
  if (saldos.some((f) => f.tipoDato !== 'DECIMAL' && f.tipoDato !== 'ENTERO'))
    errores.push('El saldo debe ser decimal o entero.');

  const telefonos = filas.filter((f) => f.destino === 'TELEFONO' && f.tipoDato !== 'TELEFONO').map((f) => f.columna);
  if (telefonos.length) errores.push(`Las columnas de teléfono deben ser tipo Teléfono: ${telefonos.join(', ')}.`);

  return errores;
}
