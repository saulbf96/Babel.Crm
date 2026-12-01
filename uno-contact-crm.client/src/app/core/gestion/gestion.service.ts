import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  PresenciaCuenta,
  ReglasCampana,
  CuentaDetalle,
  CuentaResumen,
  DemograficoResumen,
  GestionResumen,
  PromesaResumen,
  ResultadoOperacion,
  SolicitudCuenta,
  SolicitudGestion,
  SolicitudPromesa,
  SolicitudTelefono,
  TelefonoResumen,
  TipoGestion,
  DatoCampana,
  OpcionGestion,
  ProductividadDia,
} from './gestion.models';

/** Gestión de cartera contra /api/gestion. La cartera la impone la sesión. */
@Injectable({ providedIn: 'root' })
export class GestionService {
  private readonly http = inject(HttpClient);

  tipos(): Promise<TipoGestion[]> {
    return firstValueFrom(this.http.get<TipoGestion[]>('/api/gestion/tipos'));
  }

  /** Reglas de la promesa de la campaña activa (días máximos, tope = saldo, monto mínimo). */
  reglas(): Promise<ReglasCampana> {
    return firstValueFrom(this.http.get<ReglasCampana>('/api/gestion/reglas'));
  }

  consultarCuentas(texto?: string): Promise<CuentaResumen[]> {
    let params = new HttpParams();
    if (texto) params = params.set('texto', texto);
    return firstValueFrom(this.http.get<CuentaResumen[]>('/api/gestion/cuentas', { params }));
  }

  crearCuenta(solicitud: SolicitudCuenta): Promise<ResultadoOperacion> {
    return firstValueFrom(this.http.post<ResultadoOperacion>('/api/gestion/cuentas', solicitud));
  }

  cuenta(idCuenta: number): Promise<CuentaDetalle> {
    return firstValueFrom(this.http.get<CuentaDetalle>(`/api/gestion/cuentas/${idCuenta}`));
  }

  telefonos(idCuenta: number): Promise<TelefonoResumen[]> {
    return firstValueFrom(this.http.get<TelefonoResumen[]>(`/api/gestion/cuentas/${idCuenta}/telefonos`));
  }

  /** Catálogos de la captura (lugar de pago, razón de mora, fuente de ingreso) de la campaña. */
  opciones(): Promise<OpcionGestion[]> {
    return firstValueFrom(this.http.get<OpcionGestion[]>('/api/gestion/opciones'));
  }

  /** Productividad de hoy del gestor de la sesión. */
  /** "La tengo abierta" (latido) + quién más la tiene + qué gestionaron otros desde `desde` (hora del servidor). */
  presencia(idCuenta: number, desde: string | null): Promise<PresenciaCuenta> {
    return firstValueFrom(this.http.post<PresenciaCuenta>(`/api/gestion/cuentas/${idCuenta}/presencia`, { desde }));
  }

  /** Al cambiar de cuenta o salir de la pantalla. */
  liberar(idCuenta: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/gestion/cuentas/${idCuenta}/presencia`));
  }

  productividad(): Promise<ProductividadDia> {
    return firstValueFrom(this.http.get<ProductividadDia>('/api/gestion/productividad'));
  }

  /** Carátula: datos de la campaña que el layout marca para el gestor. */
  datosCampana(idCuenta: number): Promise<DatoCampana[]> {
    return firstValueFrom(this.http.get<DatoCampana[]>(`/api/gestion/cuentas/${idCuenta}/datos-campana`));
  }

  registrarTelefono(idCuenta: number, solicitud: SolicitudTelefono): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.post<ResultadoOperacion>(`/api/gestion/cuentas/${idCuenta}/telefonos`, solicitud),
    );
  }

  gestiones(idCuenta: number): Promise<GestionResumen[]> {
    return firstValueFrom(this.http.get<GestionResumen[]>(`/api/gestion/cuentas/${idCuenta}/gestiones`));
  }

  registrarGestion(solicitud: SolicitudGestion): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.post<ResultadoOperacion>(
        `/api/gestion/cuentas/${solicitud.idCuenta}/gestiones`,
        solicitud,
      ),
    );
  }

  promesas(idCuenta: number): Promise<PromesaResumen[]> {
    return firstValueFrom(this.http.get<PromesaResumen[]>(`/api/gestion/cuentas/${idCuenta}/promesas`));
  }

  registrarPromesa(solicitud: SolicitudPromesa): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.post<ResultadoOperacion>(
        `/api/gestion/cuentas/${solicitud.idCuenta}/promesas`,
        solicitud,
      ),
    );
  }

  demograficos(idCuenta: number): Promise<DemograficoResumen[]> {
    return firstValueFrom(
      this.http.get<DemograficoResumen[]>(`/api/gestion/cuentas/${idCuenta}/demograficos`),
    );
  }
}
