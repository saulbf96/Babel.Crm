export type TipoDato = 'TEXTO' | 'ENTERO' | 'DECIMAL' | 'FECHA' | 'TELEFONO';
export type Destino = 'LLAVE' | 'NOMBRE' | 'SALDO' | 'TELEFONO' | 'ADICIONAL' | 'IGNORAR';
export type Origen = 'MANUAL' | 'ARCHIVO';

export const TIPOS_DATO: { valor: TipoDato; texto: string }[] = [
  { valor: 'TEXTO', texto: 'Texto' },
  { valor: 'ENTERO', texto: 'Entero' },
  { valor: 'DECIMAL', texto: 'Decimal' },
  { valor: 'FECHA', texto: 'Fecha' },
  { valor: 'TELEFONO', texto: 'Teléfono' },
];

export const DESTINOS: { valor: Destino; texto: string }[] = [
  { valor: 'LLAVE', texto: 'Número de cuenta' },
  { valor: 'NOMBRE', texto: 'Nombre del cliente' },
  { valor: 'SALDO', texto: 'Saldo' },
  { valor: 'TELEFONO', texto: 'Teléfono' },
  { valor: 'ADICIONAL', texto: 'Dato adicional' },
  { valor: 'IGNORAR', texto: 'Ignorar' },
];

/** Campaña en la pantalla Campañas. */
export interface CampanaAdmin {
  idCartera: number;
  nombre: string;
  idCliente: number;
  cliente: string;
  activo: boolean;
  versionLayout: number | null;
  fechaLayout: string | null;
  campos: number;
  cuentas: number;
  empleados: number;
  /** #7: false = usa la lista general de resultados; true = tiene lista propia. */
  resultadosPropios: boolean;
  resultadosEnLista: number;
  promesaDiasMaximo: number;
}

/** Alta o edición de campaña: solo el nombre (el cliente se maneja por dentro con el mismo nombre). */
export interface SolicitudCampana {
  nombre: string;
  activo: boolean;
}

export interface ResultadoCampana {
  idCartera: number;
  nombre: string;
}

export interface CampoLayout {
  orden: number;
  columna: string;
  etiqueta: string;
  tipoDato: TipoDato;
  destino: Destino;
  obligatorio: boolean;
  visibleGestor: boolean;
}

export interface LayoutCampana {
  version: number;
  vigente: boolean;
  origen: Origen;
  nombreArchivo: string | null;
  usuario: string | null;
  fechaRegistro: string;
  campos: CampoLayout[];
}

export interface VersionLayout {
  version: number;
  vigente: boolean;
  origen: Origen;
  nombreArchivo: string | null;
  usuario: string | null;
  fechaRegistro: string;
  campos: number;
}

export interface ResultadoLayout {
  cambio: boolean;
  version: number;
  mensaje: string;
}

export interface ColumnaAnalizada {
  orden: number;
  columna: string;
  tipoSugerido: TipoDato;
  destinoSugerido: Destino;
  porcentajeVacios: number;
  longitudMaxima: number;
  valoresUnicos: boolean;
  ejemplos: string[];
}

export interface AnalisisArchivo {
  nombreArchivo: string;
  filas: number;
  columnas: ColumnaAnalizada[];
}

// ---------------- #7 Resultados por campaña ----------------
export interface ResultadoDeCampana {
  idTipoGestion: number;
  nombre: string;
  contacto: 'TITULAR' | 'TERCERO' | 'NO';
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
  calificacion: string | null;
  esPropio: boolean;
  incluido: boolean;
  orden: number;
}

export interface ConfiguracionResultados {
  resultadosPropios: boolean;
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  resultados: ResultadoDeCampana[];
}

export interface SolicitudResultados {
  resultadosPropios: boolean;
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  resultados: { idTipoGestion: number; orden: number }[];
}

export interface SolicitudResultadoPropio {
  idTipoGestion: number | null;
  nombre: string;
  contacto: 'TITULAR' | 'TERCERO' | 'NO';
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
}

export interface CalificacionTelefono {
  idCalificacion: number;
  nombre: string;
  tipo: string;
}

