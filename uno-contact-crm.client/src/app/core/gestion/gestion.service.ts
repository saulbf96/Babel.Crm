import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  PagoReportadoResumen,
  PresenciaCuenta,
  ReglasCampana,
  CuentaDetalle,
  CuentaResumen,
  DemograficoResumen,
  GestionResumen,
  PromesaResumen,
  ResultadoAnulacion,
  ResultadoCancelacion,
  SolicitudAnularGestion,
  ResultadoOperacion,
  SolicitudCancelarPromesa,
  SolicitudCuenta,
  SolicitudGestion,
  SolicitudPromesa,
  DeQuienTelefono,
  SolicitudTelefono,
  TelefonoResumen,
  TipoGestion,
  DatoCampana,
  OpcionGestion,
  ProductividadDia,
} from './gestion.models';
import { EN_SEGUNDO_PLANO } from '../http/segundo-plano';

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

  cuenta(idCuenta: number, enSegundoPlano = false): Promise<CuentaDetalle> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(this.http.get<CuentaDetalle>(`/api/gestion/cuentas/${idCuenta}`, { context }));
  }

  telefonos(idCuenta: number, enSegundoPlano = false): Promise<TelefonoResumen[]> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(this.http.get<TelefonoResumen[]>(`/api/gestion/cuentas/${idCuenta}/telefonos`, { context }));
  }

  /** Catálogos de la captura (lugar de pago, razón de mora, fuente de ingreso) de la campaña. */
  opciones(): Promise<OpcionGestion[]> {
    return firstValueFrom(this.http.get<OpcionGestion[]>('/api/gestion/opciones'));
  }

  /** Productividad de hoy del gestor de la sesión. */
  /** "La tengo abierta" (latido) + quién más la tiene + qué gestionaron otros desde `desde` (hora del servidor). */
  presencia(idCuenta: number, desde: string | null, enSegundoPlano = false): Promise<PresenciaCuenta> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(
      this.http.post<PresenciaCuenta>(`/api/gestion/cuentas/${idCuenta}/presencia`, { desde }, { context }),
    );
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

  editarTelefono(idCuenta: number, idTelefono: number, deQuien: DeQuienTelefono): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.put<ResultadoOperacion>(`/api/gestion/cuentas/${idCuenta}/telefonos/${idTelefono}`, deQuien),
    );
  }

  gestiones(idCuenta: number, enSegundoPlano = false): Promise<GestionResumen[]> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(this.http.get<GestionResumen[]>(`/api/gestion/cuentas/${idCuenta}/gestiones`, { context }));
  }

  registrarGestion(solicitud: SolicitudGestion): Promise<ResultadoOperacion> {
    return firstValueFrom(
      this.http.post<ResultadoOperacion>(
        `/api/gestion/cuentas/${solicitud.idCuenta}/gestiones`,
        solicitud,
      ),
    );
  }

  promesas(idCuenta: number, enSegundoPlano = false): Promise<PromesaResumen[]> {
    const context = new HttpContext().set(EN_SEGUNDO_PLANO, enSegundoPlano);
    return firstValueFrom(this.http.get<PromesaResumen[]>(`/api/gestion/cuentas/${idCuenta}/promesas`, { context }));
  }

  pagosReportados(idCuenta: number): Promise<PagoReportadoResumen[]> {
    return firstValueFrom(this.http.get<PagoReportadoResumen[]>(`/api/gestion/cuentas/${idCuenta}/pagos-reportados`));
  }

  /** Cancela una promesa (y su negociación). Sin el permiso "promesas", con la clave de quien sí lo tenga. */
  cancelarPromesa(idCuenta: number, idPromesa: number, solicitud: SolicitudCancelarPromesa): Promise<ResultadoCancelacion> {
    return firstValueFrom(
      this.http.post<ResultadoCancelacion>(`/api/gestion/cuentas/${idCuenta}/promesas/${idPromesa}/cancelar`, solicitud),
    );
  }

  /** Anula una gestión de hoy por error de captura. Sin el permiso "gestion-anular", con la clave de quien lo tenga. */
  anularGestion(idCuenta: number, idGestion: number, solicitud: SolicitudAnularGestion): Promise<ResultadoAnulacion> {
    return firstValueFrom(
      this.http.post<ResultadoAnulacion>(`/api/gestion/cuentas/${idCuenta}/gestiones/${idGestion}/anular`, solicitud),
    );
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
