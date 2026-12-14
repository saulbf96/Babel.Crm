import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Cartera } from '../catalogos/catalogos.models';
import { PersonalCartera, ResultadoAsignacion } from './carteras.models';

/** Campañas visibles y "Asignación de cartera" contra /api/carteras. */
@Injectable({ providedIn: 'root' })
export class CarterasService {
  private readonly http = inject(HttpClient);

  /** Campañas que puede ver quien está en sesión. */
  consultar(): Promise<Cartera[]> {
    return firstValueFrom(this.http.get<Cartera[]>('/api/carteras'));
  }

  /** Todas las campañas activas: destino en Asignación de cartera y lista de campañas en Alta y Editar. */
  destinos(): Promise<Cartera[]> {
    return firstValueFrom(this.http.get<Cartera[]>('/api/carteras/destinos'));
  }

  /** Empleados de la campaña en la que está la sesión, con sus cuentas activas. */
  personal(): Promise<PersonalCartera[]> {
    return firstValueFrom(this.http.get<PersonalCartera[]>('/api/carteras/personal'));
  }

  /** Cambia la campaña principal de los empleados a idCartera (la anterior se quita). */
  /** "Moverlo a <mi campaña>": lo trae a la campaña de la sesión (si también tengo acceso a la suya). */
  traer(idEmpleado: number): Promise<ResultadoAsignacion> {
    return firstValueFrom(this.http.post<ResultadoAsignacion>(`/api/carteras/traer/${idEmpleado}`, null));
  }

  asignar(idCartera: number, idsEmpleados: number[]): Promise<ResultadoAsignacion> {
    return firstValueFrom(
      this.http.post<ResultadoAsignacion>(`/api/carteras/${idCartera}/asignar`, { idsEmpleados }),
    );
  }
}
