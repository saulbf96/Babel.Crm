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

/** De quién es un teléfono. El nombre, el parentesco y la nota son solo del referido. */
export interface DeQuienTelefono {
  pertenece: 'TITULAR' | 'REFERIDO' | null;
  nombre?: string | null;
  parentesco?: string | null;
  nota?: string | null;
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
  /** null = no se sabe de quién es. */
  deQuien: DeQuienTelefono | null;
}

/** Dato de la campaña para la carátula (layout vigente, casilla "Gestor"). valor null = vino vacío. */
export interface DatoCampana {
  orden: number;
  etiqueta: string;
  tipoDato: 'TEXTO' | 'ENTERO' | 'DECIMAL' | 'FECHA' | 'TELEFONO';
  valor: string | null;
}

/** Opción del árbol de tipificación. La que tiene otras adentro (idPadre) solo abre el siguiente nivel. Vienen en su orden. */
export interface TipoGestion {
  idTipoGestion: number;
  /** null = primer nivel, después de "¿Tuviste contacto?". */
  idPadre?: number | null;
  nombre: string;
  contacto?: 'TITULAR' | 'TERCERO' | 'NO' | null;
  /** Cómo queda el teléfono al guardar. */
  idCalificacion?: number | null;
  calificacion?: string | null;
  /** Qué hace al elegirla: solo comentario, pide la promesa o pide el pago reportado. */
  accion?: 'COMENTARIO' | 'PROMESA' | 'PAGO';
  /** Solo con acción PROMESA. */
  regla?: ReglaPromesa | null;
  /** Preguntas propias de la opción. */
  campos?: CampoGestion[] | null;
}

export type Pedir = 'NO' | 'OPCIONAL' | 'OBLIGATORIO';
export type FrecuenciaPago = 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';

/** Cómo se calcula la promesa de una opción (la llena el usuario en Configuración; la revisa ReglaPromesa en Tipificacion.cs). */
export interface ReglaPromesa {
  /** LIBRE = el gestor escribe los montos; SALDO = sale de lo que debe el cliente, menos el descuento. */
  calculo: 'LIBRE' | 'SALDO';
  inicial: Pedir;
  /** Sin contar el pago inicial. */
  pagosMinimo: number;
  pagosMaximo: number;
  frecuencias: FrecuenciaPago[];
  descuentoMaximo: number;
  lugarPago: Pedir;
  razonMora: Pedir;
  fuenteIngreso: Pedir;
}

export type TipoCampo = 'TEXTO' | 'NUMERO' | 'DINERO' | 'FECHA' | 'LISTA' | 'SINO';

export interface CampoGestion {
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  /** Solo con tipo LISTA. */
  opciones?: string[] | null;
}

/** Pago que el cliente dice que ya hizo (no está confirmado por el banco). */
export interface PagoReportadoResumen {
  idPagoReportado: number;
  monto: number;
  fechaPago: string;
  medioPago: string;
  fechaRegistro: string;
  empleado: string | null;
  /** (67) Su gestión se anuló por error de captura. */
  anulado?: boolean;
}

/** Reglas de la promesa de la campaña (#7). */
export interface ReglasCampana {
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  montoMinimo: number;
  /** Cuántas promesas activas puede tener una cuenta. */
  promesasActivasMaximo: number;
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
  /** Lo contestado en las preguntas de la opción. */
  datos?: string | null;
  /** (67) Cuándo se guardó: solo las de hoy se pueden anular. */
  fechaRegistro?: string | null;
  /** (67) Si se anuló por error de captura. */
  fechaAnulacion?: string | null;
  usuarioAnulacion?: string | null;
  autorizoAnulacion?: string | null;
  motivoAnulacion?: string | null;
}

/** Anular una gestión desde Gestión. Sin el permiso "gestion-anular", con la clave de quien sí lo tenga. */
export type SolicitudAnularGestion = SolicitudCancelarPromesa;

export interface ResultadoAnulacion {
  autorizo: string | null;
  /** Promesas pendientes de esa gestión que se cancelaron con ella. */
  promesasCanceladas: number;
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
  /** Nombre que tenía la opción al guardarla; null = promesa de antes del árbol. */
  tipoPromesa: string | null;
  /** (65) Si se canceló: cuándo, quién y por qué. */
  fechaCancelacion?: string | null;
  usuarioCancelacion?: string | null;
  motivoCancelacion?: string | null;
  /** Quién autorizó con su clave (desde Gestión); null = lo canceló alguien con el permiso. */
  autorizoCancelacion?: string | null;
  /** Si es el primer pago de una negociación: cuántos pagos tiene (cancelarla cancela todo). */
  numeroPagosNegociacion?: number | null;
}

/** Cancelar una promesa desde Gestión. Sin el permiso "promesas", con la clave de quien sí lo tenga. */
export interface SolicitudCancelarPromesa {
  motivo: string;
  usuarioAutoriza: string | null;
  contrasenaAutoriza: string | null;
}

export interface ResultadoCancelacion {
  /** Quién autorizó; null = no se pidió clave. */
  autorizo: string | null;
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
  deQuien?: DeQuienTelefono;
}

export interface SolicitudGestion {
  /** Solo con resultados de acción PAGO. */
  pago?: { monto: number; fecha: string; medioPago: string } | null;
  /** Preguntas propias de la opción. */
  respuestas?: { etiqueta: string; valor: string }[];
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
  /** Opción con la que se guardó la gestión: de ella salen el tipo y las reglas. */
  idTipoGestion: number;
}

export interface ResultadoOperacion {
  id: number;
  mensaje: string;
}
