/** Carga de asignaciones tipo Cuadre (30/11/2026). */
export interface ProcesoAsignacion {
  idProceso: number;
  nombre: string;
  descripcion: string | null;
}

/** Renglón del historial. Estatus: LEYENDO, PREPARADA, APLICADA, CANCELADA, ERROR (RECIBIDA = registro viejo). */
export interface CargaAsignacion {
  idCarga: number;
  idCartera: number;
  cartera: string;
  proceso: number;
  procesoNombre: string;
  nombreArchivo: string;
  estatus: string;
  totalRegistros: number;
  procesados: number;
  errores: number;
  mensaje: string | null;
  usuario: string | null;
  fechaInicio: string;
  fechaFin: string | null;
  versionLayout: number | null;
  nuevas: number;
  actualizadas: number;
  reactivadas: number;
  salen: number;
  usuarioAplica: string | null;
  fechaAplicacion: string | null;
}

/** Vista previa (PREPARADA) o resultado (APLICADA). */
export interface ResumenCarga {
  idCarga: number;
  idCartera: number;
  cartera: string;
  nombreArchivo: string;
  estatus: string;
  versionLayout: number | null;
  totalRegistros: number;
  activasAntes: number;
  nuevas: number;
  actualizadas: number;
  reactivadas: number;
  salen: number;
  repetidas: number;
  sinCuenta: number;
  rechazadas: number;
  conAvisos: number;
  mensaje: string | null;
  usuario: string | null;
  fechaInicio: string;
  usuarioAplica: string | null;
  fechaAplicacion: string | null;
  /** Saldrían más del 30 % de las activas: confirmar dos veces. */
  salidaMasiva: boolean;
  /** Qué hace el servidor con ella en este momento; null = nada (el estatus ya es el definitivo). */
  enProceso: 'LEYENDO' | 'APLICANDO' | null;
}

/** Fila con aviso. Estado: V válida con avisos, R repetida, S sin cuenta, X rechazada. */
export interface AvisoCarga {
  fila: number;
  numeroCuenta: string | null;
  estado: string;
  avisos: string | null;
}
