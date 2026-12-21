import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { GestionResumen, ResultadoAnulacion } from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { MOTIVO_MAX, MOTIVO_MIN } from './cancelar-promesa-dialogo';
import { fechaCorta, nombreBonito } from './gestion-reglas';

export interface DatosAnularGestion {
  idCuenta: number;
  cliente: string;
  gestion: GestionResumen;
  /** La gestión trae una promesa pendiente: se cancela con ella. */
  tienePromesa: boolean;
  /** false = quien está en Gestión tiene el permiso "gestion-anular": no se le pide clave. */
  pedirClave: boolean;
}

/**
 * Anular una gestión de hoy por error de captura (07/12/2026, script 67). No se borra: queda tachada y ya no
 * cuenta en productividad ni en los intentos del teléfono. Sin el permiso, autoriza alguien que lo tenga con
 * SU usuario y contraseña (no abre sesión; los intentos fallidos cuentan para su bloqueo).
 */
@Component({
  selector: 'app-anular-gestion-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './anular-gestion-dialogo.html',
  styleUrl: './cancelar-promesa-dialogo.css',
})
export class AnularGestionDialogo {
  protected readonly datos = inject<DatosAnularGestion>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AnularGestionDialogo, ResultadoAnulacion>);
  private readonly servicio = inject(GestionService);

  protected readonly motivoMax = MOTIVO_MAX;
  protected readonly fechaCorta = fechaCorta;
  protected readonly nombreBonito = nombreBonito;

  protected readonly motivo = signal('');
  protected readonly usuario = signal('');
  protected readonly contrasena = signal('');
  protected readonly verContrasena = signal(false);
  protected readonly error = signal('');
  protected readonly enviando = signal(false);

  protected aMayusculas(valor: string): void {
    this.usuario.set((valor ?? '').toUpperCase());
  }

  protected async confirmar(): Promise<void> {
    if (this.enviando()) return;
    const motivo = this.motivo().trim();
    if (motivo.length < MOTIVO_MIN) return this.error.set(`Escribe el motivo (al menos ${MOTIVO_MIN} caracteres).`);
    if (this.datos.pedirClave && (!this.usuario().trim() || !this.contrasena().trim())) {
      return this.error.set('Escribe el usuario y la contraseña de quien autoriza.');
    }
    this.enviando.set(true);
    this.error.set('');
    try {
      const r = await this.servicio.anularGestion(this.datos.idCuenta, this.datos.gestion.idGestion, {
        motivo,
        usuarioAutoriza: this.datos.pedirClave ? this.usuario().trim() : null,
        contrasenaAutoriza: this.datos.pedirClave ? this.contrasena() : null,
      });
      this.ref.close(r);
    } catch (e) {
      this.contrasena.set('');
      this.error.set(
        e instanceof HttpErrorResponse && e.status === 400 && e.error?.title
          ? e.error.title
          : e instanceof HttpErrorResponse && e.status === 429
            ? 'Demasiados intentos. Espera un momento e intenta de nuevo.'
            : 'No se pudo anular. Intenta de nuevo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
