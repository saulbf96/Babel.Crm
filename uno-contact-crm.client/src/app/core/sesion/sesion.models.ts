/** Nombre del perfil de acceso (los perfiles viven en la base y se configuran en Configuración → Perfiles). */
export type Perfil = string;

export interface OpcionMenu {
  clave: string;
  titulo: string;
  icono: string;
  ruta: string;
  grupo?: string;
  /** Opción que junta varias pantallas (p. ej. Empleados = Consulta + Alta + Bajas): sus rutas. */
  rutas?: string[];
}

export interface Sesion {
  idEmpleado: number;
  usuario: string;
  idCartera: number;
  cartera: string;
  debeCambiarContrasena: boolean;
  perfiles: Perfil[];
  menu: OpcionMenu[];
  /** Por qué debe cambiar la contraseña: lo forzó un admin o ya venció (90 días). */
  motivoCambioContrasena?: MotivoCambioContrasena | null;
  /** Opciones de menú que puede usar (claves de CatalogoMenu). */
  permisos?: string[];
  /** ROOT: tiene todo y puede cambiarse sus propios permisos. */
  esRoot?: boolean;
  /** Minutos sin actividad para cerrar la sesión (los de su campaña). */
  minutosInactividad?: number;
}

export type MotivoCambioContrasena = 'Forzado' | 'Vencida';

export interface ResultadoInicioSesion {
  debeCambiarContrasena: boolean;
  motivoCambioContrasena?: MotivoCambioContrasena | null;
}
