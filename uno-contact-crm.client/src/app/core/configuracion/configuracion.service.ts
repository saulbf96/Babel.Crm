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

/** Administración → Configuración contra /api/configuracion. */
@Injectable({ providedIn: 'root' })
export class ConfiguracionService {
  private readonly http = inject(HttpClient);

  opciones(tipo: TipoLista): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.get<OpcionGestionAdmin[]>(`/api/configuracion/opciones/${tipo}`));
  }

  /** Alta o edición; regresa la lista actualizada. */
  guardarOpcion(solicitud: { idOpcion: number | null; tipo: TipoLista; nombre: string; activo: boolean }): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.post<OpcionGestionAdmin[]>('/api/configuracion/opciones', solicitud));
  }

  /** Solo lo que nunca se usó; regresa la lista actualizada. */
  eliminarOpcion(tipo: TipoLista, idOpcion: number): Promise<OpcionGestionAdmin[]> {
    return firstValueFrom(this.http.delete<OpcionGestionAdmin[]>(`/api/configuracion/opciones/${tipo}/${idOpcion}`));
  }

  /** Solo lo que nunca se usó; regresa la lista actualizada. */
  eliminarTipoReceso(idTipoReceso: number): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.delete<TipoRecesoAdmin[]>(`/api/configuracion/tipos-receso/${idTipoReceso}`));
  }

  tiposReceso(): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.get<TipoRecesoAdmin[]>('/api/configuracion/tipos-receso'));
  }

  /** Alta o edición; regresa la lista actualizada. */
  guardarTipoReceso(solicitud: SolicitudTipoReceso): Promise<TipoRecesoAdmin[]> {
    return firstValueFrom(this.http.post<TipoRecesoAdmin[]>('/api/configuracion/tipos-receso', solicitud));
  }
}
