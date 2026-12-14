import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Tipo de receso en Configuración (incluye inactivos y cuántas veces se ha usado). */
export interface TipoRecesoAdmin {
  idTipoReceso: number;
  nombre: string;
  minutosMaximo: number;
  activo: boolean;
  usos: number;
}

export interface SolicitudTipoReceso {
  idTipoReceso: number | null;
  nombre: string;
  minutosMaximo: number;
  activo: boolean;
  idCartera: number;
}

/** Listas de la captura de promesa que se editan en Configuración. */
export type TipoLista = 'LUGAR_PAGO' | 'RAZON_MORA' | 'FUENTE_INGRESO';

/** Opción de lista; usos = promesas que la tienen. */
export interface OpcionGestionAdmin {
  idOpcion: number;
  nombre: string;
  activo: boolean;
  usos: number;
}

/** Listas que cada campaña puede tener propias. */
export type TipoListaCampana = TipoLista | 'RECESO';

/** Campaña y qué lista usa: propia = la suya; si no, la general. */
export interface ListaCampana {
  idCartera: number;
  nombre: string;
  propia: boolean;
}

/** Administración → Configuración contra /api/configuracion. */
@Injectable({ providedIn: 'root' })
export class ConfiguracionService {
  private readonly http = inject(HttpClient);

  // ---------------- Todo es de la campaña en la que se está (el servidor rechaza cualquier otra)
  lista(tipo: TipoListaCampana, idCartera: number): Promise<ListaCampana> {
    return firstValueFrom(this.http.get<ListaCampana>(`/api/configuracion/listas/${tipo}/${idCartera}`));
  }

  /** Crea la lista propia con lo marcado de la general. */
  /** La lista propia nace vacía (12/12/2026): no se copia nada de la general. */
  crearLista(tipo: TipoListaCampana, idCartera: number): Promise<ListaCampana> {
    return firstValueFrom(this.http.post<ListaCampana>(`/api/configuracion/listas/${tipo}/${idCartera}`, { ids: [] }));
  }

  quitarLista(tipo: TipoListaCampana, idCartera: number): Promise<ListaCampana> {
    return firstValueFrom(this.http.delete<ListaCampana>(`/api/configuracion/listas/${tipo}/${idCartera}`));
  }

  /** Minutos sin actividad para cerrar la sesión. */
  async minutosSesion(idCartera: number): Promise<number> {
    return (await firstValueFrom(this.http.get<{ minutos: number }>(`/api/configuracion/inactividad/${idCartera}`))).minutos;
  }

  async guardarMinutosSesion(idCartera: number, minutos: number): Promise<number> {
    return (await firstValueFrom(this.http.put<{ minutos: number }>(`/api/configuracion/inactividad/${idCartera}`, { minutos }))).minutos;
  }

  opciones(tipo: TipoLista, idCartera: number): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.get<OpcionGestionAdmin[]>(`/api/configuracion/opciones/${tipo}`, { params: { idCartera } }));
  }

  /** Alta o edición; regresa la lista actualizada. */
  guardarOpcion(solicitud: { idOpcion: number | null; tipo: TipoLista; nombre: string; activo: boolean; idCartera: number }): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.post<OpcionGestionAdmin[]>('/api/configuracion/opciones', solicitud));
  }

  /** Solo lo que nunca se usó; regresa la lista actualizada. */
  eliminarOpcion(tipo: TipoLista, idOpcion: number, idCartera: number): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.delete<OpcionGestionAdmin[]>(`/api/configuracion/opciones/${tipo}/${idOpcion}`, { params: { idCartera } }));
  }

  /** Solo lo que nunca se usó; regresa la lista actualizada. */
  eliminarTipoReceso(idTipoReceso: number, idCartera: number): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.delete<TipoRecesoAdmin[]>(`/api/configuracion/tipos-receso/${idTipoReceso}`, { params: { idCartera } }));
  }

  tiposReceso(idCartera: number): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.get<TipoRecesoAdmin[]>('/api/configuracion/tipos-receso', { params: { idCartera } }));
  }

  /** Alta o edición; regresa la lista actualizada. */
  guardarTipoReceso(solicitud: SolicitudTipoReceso): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.post<TipoRecesoAdmin[]>('/api/configuracion/tipos-receso', solicitud));
  }
}
