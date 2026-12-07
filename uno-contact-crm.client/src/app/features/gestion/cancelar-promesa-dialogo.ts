import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { PromesaResumen, ResultadoCancelacion } from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { dinero, fechaCorta, nombreBonito } from './gestion-reglas';

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 500;

export interface DatosCancelarPromesa {
  idCuenta: number;
  cliente: string;
  promesa: PromesaResumen;
  /** false = quien está en Gestión tiene el permiso "promesas": no se le pide clave. */
  pedirClave: boolean;
}

/**
 * Cancelar una promesa (y su negociación) desde Gestión (07/12/2026).
 * Sin el permiso "promesas", la autoriza alguien que sí lo tenga con SU usuario y contraseña (no abre sesión;
 * los intentos fallidos cuentan para su bloqueo). Se cierra con el resultado al cancelar.
 */
@Component({
  selector: 'app-cancelar-promesa-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './cancelar-promesa-dialogo.html',
  styleUrl: './cancelar-promesa-dialogo.css',
})
export class CancelarPromesaDialogo {
  protected readonly datos = inject<DatosCancelarPromesa>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<CancelarPromesaDialogo, ResultadoCancelacion>);
  private readonly servicio = inject(GestionService);

  protected readonly motivoMin = MOTIVO_MIN;
  protected readonly motivoMax = MOTIVO_MAX;
  protected readonly dinero = dinero;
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
      const r = await this.servicio.cancelarPromesa(this.datos.idCuenta, this.datos.promesa.idPromesa, {
        motivo,
        usuarioAutoriza: this.datos.pedirClave ? this.usuario().trim() : null,
        contrasenaAutoriza: this.datos.pedirClave ? this.contrasena() : null,
      });
      this.ref.close(r);
    } catch (e) {
      // La contraseña se borra siempre que falla: que la vuelva a escribir quien autoriza.
      this.contrasena.set('');
      this.error.set(
        e instanceof HttpErrorResponse && e.status === 400 && e.error?.title
          ? e.error.title
          : e instanceof HttpErrorResponse && e.status === 429
            ? 'Demasiados intentos. Espera un momento e intenta de nuevo.'
            : 'No se pudo cancelar. Intenta de nuevo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
