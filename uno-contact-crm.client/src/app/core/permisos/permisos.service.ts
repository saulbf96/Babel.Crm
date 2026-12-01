import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Opción de menú que se puede dar como permiso. */
export interface OpcionPermiso {
  clave: string;
  titulo: string;
  grupo: string;
  icono: string;
}

/** Permisos actuales de un empleado (sección Permisos de Editar). */
export interface PermisosEmpleado {
  tieneUsuario: boolean;
  esRoot: boolean;
  esUstedMismo: boolean;
  puedeEditar: boolean;
  motivo: string | null;
  permisos: string[];
  /** Perfil de acceso actual (null = sin perfil). */
  idPerfil: number | null;
}

/** Perfil de acceso que se puede elegir en el alta/edición. */
export interface PerfilOpcion {
  idPerfil: number;
  nombre: string;
  descripcion: string | null;
}

@Injectable({ providedIn: 'root' })
export class PermisosService {
  private readonly http = inject(HttpClient);
  private catalogoCache?: Promise<OpcionPermiso[]>;

  catalogo(): Promise<OpcionPermiso[]> {
    return (this.catalogoCache ??= firstValueFrom(this.http.get<OpcionPermiso[]>('/api/permisos/catalogo')));
  }

  /** Perfiles activos (qué puede hacer cada persona en el sistema). */
  perfiles(): Promise<PerfilOpcion[]> {
    return firstValueFrom(this.http.get<PerfilOpcion[]>('/api/permisos/perfiles'));
  }

  /** Permisos que trae un perfil (para marcar las casillas al elegirlo). */
  delPerfil(idPerfil: number): Promise<string[]> {
    return firstValueFrom(this.http.get<string[]>(`/api/permisos/perfil/${idPerfil}`));
  }

  deEmpleado(idEmpleado: number): Promise<PermisosEmpleado> {
    return firstValueFrom(this.http.get<PermisosEmpleado>(`/api/empleados/${idEmpleado}/permisos`));
  }
}
