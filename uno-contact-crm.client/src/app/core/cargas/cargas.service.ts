import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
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

  /** Sube el archivo; regresa la vista previa (todavía no cambia ninguna cuenta). */
  preparar(idCartera: number, archivo: File): Promise<ResumenCarga> {
    const datos = new FormData();
    datos.append('idCartera', String(idCartera));
    datos.append('archivo', archivo, archivo.name);
    return firstValueFrom(this.http.post<ResumenCarga>('/api/cargas/preparar', datos));
  }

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
