import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Perfil, ResultadoInicioSesion, Sesion } from './sesion.models';

/** Sesión del usuario del CRM. La cookie la maneja el servidor (HttpOnly); aquí solo se leen sus datos. */
export type MotivoCierre = 'SALIO' | 'EXPIRO_INACTIVIDAD' | 'SIN_PERMISO_URL' | 'FIN_HORARIO';

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly http = inject(HttpClient);
  private readonly _sesion = signal<Sesion | null>(null);

  readonly sesion = this._sesion.asReadonly();
  readonly autenticado = computed(() => this._sesion() !== null);
  readonly menu = computed(() => this._sesion()?.menu ?? []);
  readonly usuario = computed(() => this._sesion()?.usuario ?? '');
  readonly cartera = computed(() => this._sesion()?.cartera ?? '');
  readonly debeCambiarContrasena = computed(() => this._sesion()?.debeCambiarContrasena ?? false);

  /** Recupera la sesión vigente (si la cookie sigue activa). Sin sesión, queda en null. */
  async cargar(): Promise<void> {
    try {
      this._sesion.set(await firstValueFrom(this.http.get<Sesion>('/api/sesion')));
    } catch {
      this._sesion.set(null);
    }
  }

  async iniciarSesion(usuario: string, contrasena: string): Promise<ResultadoInicioSesion> {
    const resultado = await firstValueFrom(
      this.http.post<ResultadoInicioSesion>('/api/acceso/iniciar', { usuario, contrasena }),
    );
    await this.cargar();
    this.animarInicio = true; // la siguiente vez que se muestre Inicio, con animación
    return resultado;
  }

  /**
   * Animación de bienvenida: solo después de un inicio de sesión exitoso. Vive en memoria,
   * así que un F5 la borra (no anima) y al regresar a Inicio desde otro módulo ya se consumió.
   */
  private animarInicio = false;

  /** true una sola vez después del login; las siguientes llamadas regresan false. */
  consumirAnimacionInicio(): boolean {
    const animar = this.animarInicio;
    this.animarInicio = false;
    return animar;
  }

  /** Cambia la contraseña del usuario autenticado y refresca la sesión (baja la bandera). */
  async cambiarContrasena(nueva: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/acceso/cambiar-contrasena', { nueva }));
    await this.cargar();
  }

  /**
   * Cierra la sesión. El motivo queda en la auditoría de sesiones: SALIO (botón), EXPIRO_INACTIVIDAD,
   * SIN_PERMISO_URL (con la pantalla que quiso abrir) o FIN_HORARIO.
   */
  async cerrarSesion(motivo: MotivoCierre = 'SALIO', detalle?: string): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/acceso/cerrar', { motivo, detalle: detalle ?? null }));
    } finally {
      this._sesion.set(null);
    }
  }

  /** Cambia la cartera activa de la sesión (reemite la cookie en el servidor). */
  async cambiarCartera(idCartera: number): Promise<void> {
    await firstValueFrom(
      this.http.post<{ idCartera: number; nombre: string }>('/api/sesion/cartera', { idCartera }),
    );
    await this.cargar();
  }

  /** Se usa cuando el servidor responde 401 (sesión vencida). */
  limpiar(): void {
    this._sesion.set(null);
  }

  tienePerfil(perfil: Perfil): boolean {
    return this._sesion()?.perfiles.includes(perfil) ?? false;
  }

  /** Permisos de la sesión (opciones de menú). */
  readonly permisos = computed(() => new Set(this._sesion()?.permisos ?? []));
  readonly esRoot = computed(() => this._sesion()?.esRoot ?? false);

  tienePermiso(clave: string): boolean {
    return this.esRoot() || this.permisos().has(clave);
  }

  /** Solo administradores (o ROOT) dan permisos. */
  /** Todos menos los gestores/asesores (siempre limitado a los permisos que uno mismo tiene). */
  puedeAdministrarPermisos(): boolean {
    // Lo decide el permiso 'administrar-permisos' de su perfil (antes: fijo Administrador o Supervisor).
    return this.esRoot() || this.tienePermiso('administrar-permisos');
  }

  /** Lo que puede dar o quitar: ROOT todo (null); un admin, solo lo que él tiene. */
  permisosQuePuedeDar(): ReadonlySet<string> | null {
    return this.esRoot() ? null : this.permisos();
  }
}
