/** Empleado que se puede cambiar de campaña en "Asignación de cartera". */
export interface PersonalCartera {
  idEmpleado: number;
  nombreCompleto: string;
  usuario: string | null;
  puesto: string;
  /** Su campaña principal actual. */
  idCartera: number;
  cartera: string;
  /** Cuentas activas en su principal. Con cuentas no se puede cambiar. */
  cuentas: number;
  /** Sus adicionales, que se van con él: "SEARS (340 cuentas), BAZ_MOVILIDAD". */
  adicionales: string | null;
}

export interface ResultadoAsignacion {
  asignados: number;
  omitidos: number;
  mensaje: string;
}
