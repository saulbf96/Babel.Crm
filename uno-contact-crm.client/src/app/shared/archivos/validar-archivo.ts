/** Tipos de archivo que se aceptan para layouts y cargas (el servidor vuelve a validar el contenido). */
export const EXTENSIONES_PERMITIDAS = ['xlsx', 'csv', 'txt'];

/** Megas máximos: Campañas (leer layout) 60 MB; Carga de asignaciones 100 MB (igual que el servidor). */
export const MB_LAYOUT = 60;
export const MB_CARGA = 100;

/**
 * Revisa el archivo ANTES de subirlo para avisar de inmediato.
 * Regresa el mensaje de error, o null si se puede subir.
 */
export function validarArchivo(archivo: File, maximoMb: number): string | null {
  const extension = archivo.name.split('.').pop()?.toLowerCase() ?? '';
  if (extension === 'xls') return 'El formato .xls (Excel 97-2003) no se puede leer. Ábrelo en Excel y guárdalo como .xlsx o .csv.';
  if (!EXTENSIONES_PERMITIDAS.includes(extension)) return `"${archivo.name}" no es un archivo válido. Sube un archivo .xlsx o .csv.`;
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (archivo.size > maximoMb * 1024 * 1024)
    return `El archivo pesa ${(archivo.size / 1024 / 1024).toFixed(1)} MB y el máximo es ${maximoMb} MB.`;
  return null;
}
