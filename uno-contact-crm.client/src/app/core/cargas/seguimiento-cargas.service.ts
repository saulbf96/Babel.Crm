import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { SesionService } from '../sesion/sesion.service';
import { ResumenCarga } from './cargas.models';
import { CargasService } from './cargas.service';

/** Dónde se recuerda la carga sin terminar, para retomarla después de recargar o volver a entrar. */
export const CLAVE_CARGA = 'unocontact.cargaEnCurso';
export const MS_CONSULTA = 2000;

/**
 * Sigue la carga de asignaciones aunque se cambie de pantalla o se recargue (02/12/2026).
 * El trabajo lo hace el servidor; aquí solo se pregunta cómo va y se avisa al terminar, en cualquier pantalla.
 */
@Injectable({ providedIn: 'root' })
export class SeguimientoCargasService {
  private readonly cargas = inject(CargasService);
  private readonly avisos = inject(AvisosService);
  private readonly sesion = inject(SesionService);

  private readonly _actual = signal<ResumenCarga | null>(null);
  /** La carga que se está siguiendo: en proceso, esperando confirmación o recién aplicada. */
  readonly actual = this._actual.asReadonly();

  /** La pantalla de carga está abierta: ahí la vista previa se ve sola, no hace falta avisar. */
  pantallaAbierta = false;

  private retomando?: Promise<void>;
  /** Cada seguimiento nuevo invalida al anterior (solo uno consulta a la vez). */
  private turno = 0;

  seguir(carga: ResumenCarga): void {
    const turno = ++this.turno;
    this._actual.set(carga);
    this.recordar(carga.enProceso || carga.estatus === 'PREPARADA' ? carga.idCarga : null);
    if (carga.enProceso) void this.consultarHastaTerminar(carga, turno);
  }

  olvidar(): void {
    this.turno++;
    this._actual.set(null);
    this.recordar(null);
  }

  /** Al entrar al sistema o a la pantalla: si quedó una carga sin terminar, la vuelve a seguir. */
  retomar(): Promise<void> {
    return (this.retomando ??= this.buscarPendiente().finally(() => (this.retomando = undefined)));
  }

  private async buscarPendiente(): Promise<void> {
    const id = this.recordada();
    if (this._actual() || !id) return;
    const turno = this.turno;
    try {
      const carga = await this.cargas.consultarCarga(id, true);
      if (turno !== this.turno) return; // mientras tanto empezó otra
      if (carga.enProceso || carga.estatus === 'PREPARADA') this.seguir(carga);
      else {
        this.recordar(null);
        this.avisarFin(carga, carga.estatus === 'APLICADA' ? 'APLICANDO' : 'LEYENDO');
      }
    } catch (e) {
      // Ya no existe o no es de este usuario: se olvida. Sin conexión: se conserva para la próxima.
      if (e instanceof HttpErrorResponse && [400, 403, 404].includes(e.status)) this.recordar(null);
    }
  }

  private async consultarHastaTerminar(carga: ResumenCarga, turno: number): Promise<void> {
    let paso = carga.enProceso;
    while (paso) {
      await new Promise((listo) => setTimeout(listo, MS_CONSULTA));
      if (turno !== this.turno) return;
      if (!this.sesion.autenticado()) {
        // Cerró sesión: el servidor sigue; se retoma al volver a entrar.
        this.turno++;
        this._actual.set(null);
        return;
      }
      try {
        const nueva = await this.cargas.consultarCarga(carga.idCarga, true);
        if (turno !== this.turno) return;
        this._actual.set(nueva);
        if (!nueva.enProceso) {
          this.recordar(nueva.estatus === 'PREPARADA' ? nueva.idCarga : null);
          this.avisarFin(nueva, paso);
        }
        paso = nueva.enProceso;
      } catch (e) {
        if (e instanceof HttpErrorResponse && [400, 403, 404].includes(e.status)) {
          if (turno === this.turno) this.olvidar();
          return;
        }
        /* sin conexión: se vuelve a preguntar */
      }
    }
  }

  private avisarFin(c: ResumenCarga, paso: string): void {
    if (c.estatus === 'APLICADA') this.avisos.exito(`Carga aplicada en ${c.cartera}.`);
    else if (c.estatus === 'CANCELADA') {
      // Se canceló sola al confirmar (cambió el layout, ya hay una carga más nueva…): se dice por qué. 11/12/2026.
      if (paso === 'APLICANDO' && c.mensaje) this.avisos.error(c.mensaje, 12000, `Carga de ${c.cartera}`);
      return;
    }
    else if (c.estatus === 'PREPARADA' && paso === 'LEYENDO') {
      if (!this.pantallaAbierta)
        this.avisos.exito(`El archivo de ${c.cartera} ya está listo. Entra a Carga de asignaciones para revisarlo y confirmar.`);
    } else {
      // LEYENDO sin nadie trabajando = el servidor se apagó de golpe a media lectura.
      const mensaje = c.estatus === 'LEYENDO' ? 'La lectura del archivo se interrumpió. Vuelve a subirlo.' : c.mensaje;
      this.avisos.error(mensaje ?? 'No se pudo terminar la carga.', 12000, `Carga de ${c.cartera}`);
    }
  }

  private recordada(): number {
    try {
      return Number(localStorage.getItem(CLAVE_CARGA)) || 0;
    } catch {
      return 0;
    }
  }

  private recordar(idCarga: number | null): void {
    try {
      if (idCarga) localStorage.setItem(CLAVE_CARGA, String(idCarga));
      else localStorage.removeItem(CLAVE_CARGA);
    } catch {
      /* modo privado: no se recuerda al recargar, pero sigue en el servidor y en el historial */
    }
  }
}
