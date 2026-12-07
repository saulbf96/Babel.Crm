import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AgendaResumen,
  EstadoRecesoProgramado,
  NegociacionResumen,
  RecesoActivo,
  RecesoResumen,
  ResultadoOperacion,
  SolicitudActualizaDemografico,
  SolicitudAgenda,
  TipoReceso,
} from './herramientas.models';
import { EN_SEGUNDO_PLANO } from '../http/segundo-plano';

/** Herramientas de gestión contra /api/herramientas. Cartera y empleado los impone la sesión. */
@Injectable({ providedIn: 'root' })
export class HerramientasService {
  private readonly http = inject(HttpClient);

  tiposReceso(): Promise<TipoReceso[]> {
    return firstValueFrom(this.http.get<TipoReceso[]>('/api/herramientas/tipos-receso'));
  }

  recesos(): Promise<RecesoResumen[]> {
    return firstValueFrom(this.http.get<RecesoResumen[]>('/api/herramientas/recesos'));
  }

  /** Se pregunta solo cada cierto tiempo: si falla no abre ventana de error. */
  recesoProgramado(): Promise<EstadoRecesoProgramado> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, true);
    return firstValueFrom(this.http.get<EstadoRecesoProgramado>('/api/receso-programado', { context }));
  }

  iniciarRecesoProgramado(idProgramado: number): Promise<EstadoRecesoProgramado> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, true);
    return firstValueFrom(
      this.http.post<EstadoRecesoProgramado>(`/api/receso-programado/${idProgramado}`, {}, { context }),
    );
  }

  iniciarReceso(tipo: string): Promise<RecesoActivo> {
    return firstValueFrom(
      this.http.post<RecesoActivo>('/api/herramientas/recesos', { texto: tipo }),
    );
  }

  finalizarReceso(idReceso: number): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.post<ResultadoOperacion>(`/api/herramientas/recesos/${idReceso}/fin`, {}),
    );
  }

  agenda(idCuenta: number): Promise<AgendaResumen[]> {
    return firstValueFrom(this.http.get<AgendaResumen[]>(`/api/herramientas/agenda/${idCuenta}`));
  }

  registrarAgenda(solicitud: SolicitudAgenda): Promise<ResultadoOperacion> {
    return firstValueFrom(this.http.post<ResultadoOperacion>('/api/herramientas/agenda', solicitud));
  }

  negociaciones(idCuenta: number): Promise<NegociacionResumen[]> {
    return firstValueFrom(
      this.http.get<NegociacionResumen[]>(`/api/herramientas/negociaciones/${idCuenta}`),
    );
  }

  actualizarDemografico(solicitud: SolicitudActualizaDemografico): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.put<ResultadoOperacion>(
        `/api/herramientas/demograficos/${solicitud.idCuenta}`,
        solicitud,
      ),
    );
  }
}
