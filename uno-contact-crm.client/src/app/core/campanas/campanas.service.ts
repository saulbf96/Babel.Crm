import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AnalisisArchivo,
  CampanaAdmin,
  CampoLayout,
  LayoutCampana,
  Origen,
  ResultadoCampana,
  ResultadoLayout,
  SolicitudCampana,
  VersionLayout,
} from './campanas.models';

/** Campañas y su layout de carga contra /api/campanas. */
@Injectable({ providedIn: 'root' })
export class CampanasService {
  private readonly http = inject(HttpClient);

  consultar(): Promise<CampanaAdmin[]> {
    return firstValueFrom(this.http.get<CampanaAdmin[]>('/api/campanas'));
  }

  crear(solicitud: SolicitudCampana): Promise<ResultadoCampana> {
    return firstValueFrom(this.http.post<ResultadoCampana>('/api/campanas', solicitud));
  }

  editar(idCartera: number, solicitud: SolicitudCampana): Promise<ResultadoCampana> {
    return firstValueFrom(this.http.put<ResultadoCampana>(`/api/campanas/${idCartera}`, solicitud));
  }

  /** Layout vigente (o la versión pedida). null si la campaña aún no tiene layout. */
  layout(idCartera: number, version?: number): Promise<LayoutCampana | null> {
    const params = version ? new HttpParams().set('version', version) : undefined;
    return firstValueFrom(this.http.get<LayoutCampana | null>(`/api/campanas/${idCartera}/layout`, { params }));
  }

  versiones(idCartera: number): Promise<VersionLayout[]> {
    return firstValueFrom(this.http.get<VersionLayout[]>(`/api/campanas/${idCartera}/layout/versiones`));
  }

  guardarLayout(idCartera: number, campos: CampoLayout[], origen: Origen, nombreArchivo: string | null): Promise<ResultadoLayout> {
    return firstValueFrom(
      this.http.put<ResultadoLayout>(`/api/campanas/${idCartera}/layout`, { campos, origen, nombreArchivo }),
    );
  }

  /** Lee un archivo de ejemplo y propone columnas; no guarda nada. */
  analizar(archivo: File): Promise<AnalisisArchivo> {
    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name);
    return firstValueFrom(this.http.post<AnalisisArchivo>('/api/campanas/analizar-archivo', datos));
  }
}
