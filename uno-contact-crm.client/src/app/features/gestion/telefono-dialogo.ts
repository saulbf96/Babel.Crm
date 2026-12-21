import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { DeQuienTelefono, TelefonoResumen } from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { PARENTESCOS, telefonoBonito } from './gestion-reglas';

export interface DatosTelefono {
  idCuenta: number;
  /** null = agregar uno nuevo. */
  telefono: TelefonoResumen | null;
}

/** Agregar un teléfono o cambiar de quién es (titular o referido). Guarda y regresa el número; nada si se cancela. */
@Component({
  selector: 'app-telefono-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatButtonToggleModule, MatDialogClose, MatIconModule],
  templateUrl: './telefono-dialogo.html',
  styleUrl: './negociar-dialogo.css',
})
export class TelefonoDialogo {
  protected readonly datos = inject<DatosTelefono>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<TelefonoDialogo, string>>(MatDialogRef);
  private readonly servicio = inject(GestionService);

  protected readonly parentescos = PARENTESCOS;
  protected readonly telefonoBonito = telefonoBonito;
  private readonly antes = this.datos.telefono?.deQuien;

  protected readonly numero = signal('');
  protected readonly pertenece = signal<DeQuienTelefono['pertenece']>(this.antes?.pertenece ?? null);
  protected readonly nombre = signal(this.antes?.nombre ?? '');
  protected readonly parentesco = signal(this.antes?.parentesco ?? '');
  protected readonly nota = signal(this.antes?.nota ?? '');
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  protected async guardar(): Promise<void> {
    if (this.guardando()) return;
    const telefono = this.datos.telefono;
    const numero = telefono?.numero ?? this.numero().replace(/\D/g, '');
    if (!telefono && numero.length !== 10) return this.error.set('El teléfono debe tener 10 dígitos.');
    if (!telefono && !this.pertenece()) return this.error.set('Indica si es del titular o de un referido.');
    if (this.pertenece() === 'REFERIDO' && !this.parentesco()) return this.error.set('Elige el parentesco.');

    const deQuien: DeQuienTelefono =
      this.pertenece() === 'REFERIDO'
        ? { pertenece: 'REFERIDO', nombre: this.nombre(), parentesco: this.parentesco(), nota: this.nota() }
        : { pertenece: this.pertenece() };
    this.guardando.set(true);
    this.error.set('');
    try {
      if (telefono) await this.servicio.editarTelefono(this.datos.idCuenta, telefono.idTelefono, deQuien);
      else await this.servicio.registrarTelefono(this.datos.idCuenta, { numero, origen: 'GESTOR', deQuien });
      this.ref.close(numero);
    } catch (e) {
      this.error.set((e instanceof HttpErrorResponse && e.error?.title) || 'No se pudo guardar el teléfono.');
    } finally {
      this.guardando.set(false);
    }
  }
}
