import { SolicitudNegociacion } from '../herramientas/herramientas.models';

/** Modelos del módulo de Gestión (equivalente a FRM_GESTION_CARTERA). */
export interface CuentaResumen {
  idCuenta: number;
  idCartera: number;
  cartera: string;
  idControlLegacy: number | null; // null = cuenta cargada en UNO Contact
  numeroCuenta: string;
  nombreCliente: string | null;
  situacionCuenta: string | null;
  razonMora: string | null;
  saldo: number | null;
  empleado: string | null;
  activo: boolean;
  fechaRegistro: string;
}

export interface CuentaDetalle {
  idCuenta: number;
  idCartera: number;
  cartera: string;
  idControlLegacy: number | null; // null = cuenta cargada en UNO Contact
  numeroCuenta: string;
  nombreCliente: string | null;
  situacionCuenta: string | null;
  razonMora: string | null;
  saldo: number | null;
  idSegmento: number;
  idProducto: number;
  idCampana: number;
  activo: boolean;
  fechaRegistro: string;
}

export interface TelefonoResumen {
  idTelefono: number;
  numero: string;
  tipo: string | null;
  calificacion: number | null;
  origen: string | null;
  activo: boolean;
  fechaRegistro: string;
  /** Veces que se marcó (gestiones con ese número) y cuántas sin contacto. */
  intentos: number;
  fallidos: number;
  ultimaGestion: string | null;
  /** Calificación del número (la pone sola cada gestión, como BABEL). */
  calificacionNombre: string | null;
  calificacionTipo: 'POSITIVA' | 'NEUTRA' | 'NEGATIVA' | null;
}

/** Dato de la campaña para la carátula (layout vigente, casilla "Gestor"). valor null = vino vacío. */
export interface DatoCampana {
  orden: number;
  etiqueta: string;
  tipoDato: 'TEXTO' | 'ENTERO' | 'DECIMAL' | 'FECHA' | 'TELEFONO';
  valor: string | null;
}

/** Resultado de una gestión ("¿Qué pasó?"). contacto = grupo de "¿Tuviste contacto?"; calificacion = cómo queda el teléfono. */
export interface TipoGestion {
  idTipoGestion: number;
  nombre: string;
  contacto?: 'TITULAR' | 'TERCERO' | 'NO' | null;
  orden?: number | null;
  idCalificacion?: number | null;
  calificacion?: string | null;
  /** Qué hace al elegirlo (#7, configurable por campaña): solo comentario o pide la promesa. */
  accion?: 'COMENTARIO' | 'PROMESA';
}

/** Reglas de la promesa de la campaña (#7). */
export interface ReglasCampana {
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  montoMinimo: number;
}

export interface GestionResumen {
  idGestion: number;
  idTipoGestion: number;
  tipoGestion: string;
  comentario: string | null;
  telefonoMarcado: string | null;
  inbound: boolean;
  fechaInicio: string;
  fechaFin: string | null;
  tiempoLlamadaSegundos: number | null;
  tiempoEscrituraSegundos: number | null;
  empleado: string | null;
}

export interface PromesaResumen {
  idPromesa: number;
  monto: number;
  fechaPromesa: string;
  lugarPago: string | null;
  fuenteIngreso: string | null;
  razonMora: string | null;
  notas: string | null;
  estatus: string;
  idGestion: number | null;
  fechaRegistro: string;
}

export interface DemograficoResumen {
  idDemografico: number;
  calle: string | null;
  colonia: string | null;
  codigoPostal: string | null;
  delegacion: string | null;
  estado: string | null;
  telefono: string | null;
  email: string | null;
  fechaRegistro: string;
}

export interface SolicitudCuenta {
  idControlLegacy: number;
  numeroCuenta: string;
  nombreCliente?: string | null;
  situacionCuenta?: string | null;
  razonMora?: string | null;
  saldo?: number | null;
}

export interface SolicitudTelefono {
  numero: string;
  tipo?: string | null;
  calificacion?: number | null;
  origen?: string | null;
}

export interface SolicitudGestion {
  idCuenta: number;
  idTipoGestion: number;
  comentario?: string | null;
  idTelefono?: number | null;
  telefonoMarcado?: string | null;
  inbound: boolean;
  tiempoLlamadaSegundos?: number | null;
  tiempoEscrituraSegundos?: number | null;
  /** Tiempo sin gestionar antes de esta gestión (como BABEL). */
  tiempoMuertoSegundos?: number | null;
}

/** Opción de catálogo de la captura. */
export interface OpcionGestion {
  tipo: 'LUGAR_PAGO' | 'RAZON_MORA' | 'FUENTE_INGRESO';
  nombre: string;
}

/** Productividad de HOY del gestor de la sesión (desde el servidor). */
/** Otro gestor con la cuenta abierta ahora mismo. */
export interface UsoCuenta {
  usuario: string;
  desde: string;
}

/** Gestión que guardó OTRO gestor mientras yo tenía la cuenta abierta. */
export interface GestionAjena {
  usuario: string;
  fecha: string;
  resultado: string;
}

/** Presencia en una cuenta: hora del servidor, quién más la tiene abierta y qué gestionaron otros. */
export interface PresenciaCuenta {
  ahora: string;
  abierta: UsoCuenta[];
  gestionesDesde: GestionAjena[];
}

export interface ProductividadDia {
  gestiones: number;
  contactos: number;
  contactosTitular: number;
  promesas: number;
  montoPromesas: number;
  segundosLlamada: number;
}

export interface SolicitudPromesa {
  idCuenta: number;
  idGestion?: number | null;
  monto: number;
  fechaPromesa: string;
  lugarPago?: string | null;
  fuenteIngreso?: string | null;
  razonMora?: string | null;
  notas?: string | null;
  negociacion?: SolicitudNegociacion | null;
}

export interface ResultadoOperacion {
  id: number;
  mensaje: string;
}
