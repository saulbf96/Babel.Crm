import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { EN_SEGUNDO_PLANO } from '../http/segundo-plano';
import { AvisoCarga, CargaAsignacion, ProcesoAsignacion, ResumenCarga } from './cargas.models';

/** Carga de asignaciones tipo Cuadre contra /api/cargas: preparar → vista previa → aplicar o cancelar. */
@Injectable({ providedIn: 'root' })
export class CargasService {
  private readonly http = inject(HttpClient);

  procesos(): Promise<ProcesoAsignacion[]> {
    return firstValueFrom(this.http.get<ProcesoAsignacion[]>('/api/cargas/procesos'));
  }

  consultar(idCartera?: number): Promise<CargaAsignacion[]> {
    let params = new HttpParams();
    if (idCartera != null) params = params.set('idCartera', idCartera);
    return firstValueFrom(this.http.get<CargaAsignacion[]>('/api/cargas', { params }));
  }

  /** Cómo va una carga. */
  consultarCarga(idCarga: number, enSegundoPlano = false): Promise<ResumenCarga> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(this.http.get<ResumenCarga>(`/api/cargas/${idCarga}`, { context }));
  }

  /** Sube el archivo; el servidor lo sigue leyendo aunque se cierre la pantalla (todavía no cambia ninguna cuenta). */
  preparar(idCartera: number, archivo: File): Promise<ResumenCarga> {
    const datos = new FormData();
    datos.append('idCartera', String(idCartera));
    datos.append('archivo', archivo, archivo.name);
    return firstValueFrom(this.http.post<ResumenCarga>('/api/cargas/preparar', datos));
  }

  /** Confirma; el servidor la aplica aunque se cierre la pantalla. */
  aplicar(idCarga: number, confirmaSalidaMasiva: boolean): Promise<ResumenCarga> {
    return firstValueFrom(this.http.post<ResumenCarga>(`/api/cargas/${idCarga}/aplicar`, { confirmaSalidaMasiva }));
  }

  cancelar(idCarga: number): Promise<void> {
    return firstValueFrom(this.http.post<void>(`/api/cargas/${idCarga}/cancelar`, {}));
  }

  avisos(idCarga: number): Promise<AvisoCarga[]> {
    return firstValueFrom(this.http.get<AvisoCarga[]>(`/api/cargas/${idCarga}/avisos`));
  }
}
