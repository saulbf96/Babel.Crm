import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { DemograficoResumen } from '../../core/gestion/gestion.models';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';

export interface DatosDomicilio {
  idCuenta: number;
  /** null = agregar uno nuevo. */
  domicilio: DemograficoResumen | null;
}

/** Agregar o editar un domicilio y su correo. Guarda y regresa true; nada si se cancela. */
@Component({
  selector: 'app-domicilio-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatDialogClose, MatIconModule],
  templateUrl: './domicilio-dialogo.html',
  styleUrl: './negociar-dialogo.css',
})
export class DomicilioDialogo {
  protected readonly datos = inject<DatosDomicilio>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<DomicilioDialogo, boolean>>(MatDialogRef);
  private readonly servicio = inject(HerramientasService);

  private readonly antes = this.datos.domicilio;
  protected readonly calle = signal(this.antes?.calle ?? '');
  protected readonly colonia = signal(this.antes?.colonia ?? '');
  protected readonly codigoPostal = signal(this.antes?.codigoPostal ?? '');
  protected readonly delegacion = signal(this.antes?.delegacion ?? '');
  protected readonly estado = signal(this.antes?.estado ?? '');
  protected readonly email = signal(this.antes?.email ?? '');
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  protected async guardar(): Promise<void> {
    if (this.guardando()) return;
    const d = {
      calle: this.calle().trim(),
      colonia: this.colonia().trim(),
      codigoPostal: this.codigoPostal().trim(),
      delegacion: this.delegacion().trim(),
      estado: this.estado().trim(),
      email: this.email().trim(),
    };
    if (!Object.values(d).some(Boolean)) return this.error.set('Captura el domicilio o el correo.');
    // Hay códigos postales viejos incompletos: solo se exige si lo cambió.
    if (d.codigoPostal && d.codigoPostal !== this.antes?.codigoPostal && !/^\d{5}$/.test(d.codigoPostal))
      return this.error.set('El código postal debe tener 5 dígitos.');
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) return this.error.set('El correo no es válido.');

    this.guardando.set(true);
    this.error.set('');
    try {
      await this.servicio.actualizarDemografico({
        idCuenta: this.datos.idCuenta,
        idDemografico: this.antes?.idDemografico ?? null,
        ...d,
      });
      this.ref.close(true);
    } catch (e) {
      this.error.set((e instanceof HttpErrorResponse && e.error?.title) || 'No se pudo guardar el domicilio.');
    } finally {
      this.guardando.set(false);
    }
  }
}
