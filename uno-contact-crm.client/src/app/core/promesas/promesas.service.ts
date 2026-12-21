import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Activas = pendientes con fecha de hoy en adelante; Vencidas = pendientes con fecha pasada. */
export type EstatusPromesa = 'Activas' | 'Vencidas' | 'Canceladas' | 'Todas';

/** Todo, solo promesas (sin negociación) o solo negociaciones. */
export type TipoRegistro = 'Todo' | 'Promesas' | 'Negociaciones';

/** Renglón: una promesa (con su negociación si tiene) o una negociación de BABEL sin promesa. */
export interface PromesaAdmin {
  /** null = negociación de BABEL sin promesa. */
  idPromesa: number | null;
  idCuenta: number;
  numeroCuenta: string;
  nombreCliente: string | null;
  cartera: string;
  gestor: string | null;
  monto: number;
  fechaPromesa: string;
  tipoPromesa: string | null;
  /** ACTIVA, VENCIDA, CANCELADA, CUMPLIDA o ROTA (las dos últimas vienen de BABEL). */
  estatus: string;
  fechaRegistro: string;
  /** Si la promesa es el primer pago de una negociación. */
  idNegociacion: number | null;
  numeroPagos: number | null;
  montoFinal: number | null;
  /** Negociación de BABEL: sin promesa ni detalle de pagos. */
  deBabel: boolean;
  fechaCancelacion: string | null;
  usuarioCancelacion: string | null;
  motivoCancelacion: string | null;
}

/** Promesas y negociaciones contra /api/promesas (script 65). */
@Injectable({ providedIn: 'root' })
export class PromesasService {
  private readonly http = inject(HttpClient);

  consultar(estatus: EstatusPromesa, tipo: TipoRegistro, texto: string): Promise<PromesaAdmin[]> {
    let params = new HttpParams().set('estatus', estatus).set('tipo', tipo);
    if (texto.trim()) params = params.set('texto', texto.trim());
    return firstValueFrom(this.http.get<PromesaAdmin[]>('/api/promesas', { params }));
  }

  cancelar(idPromesa: number, motivo: string): Promise<void> {
    return firstValueFrom(this.http.post<void>(`/api/promesas/${idPromesa}/cancelar`, { motivo }));
  }

  /** Solo negociaciones de BABEL (sin promesa); las demás se cancelan con su promesa. */
  cancelarNegociacion(idNegociacion: number, motivo: string): Promise<void> {
    return firstValueFrom(this.http.post<void>(`/api/promesas/negociacion/${idNegociacion}/cancelar`, { motivo }));
  }
}
