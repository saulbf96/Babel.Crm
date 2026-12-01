import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

/**
 * X para cerrar una ventana (diálogo) sin bajar hasta "Cancelar" (01/12/2026). Va al final del encabezado
 * de la ventana (fila flex) y se pega a la derecha. Cierra sin guardar, igual que Cancelar.
 */
@Component({
  selector: 'app-cerrar-ventana',
  imports: [MatButtonModule, MatDialogModule, MatIconModule, MatTooltipModule],
  template: `
    <button mat-icon-button type="button" mat-dialog-close class="cerrar-ventana" matTooltip="Cerrar" aria-label="Cerrar ventana">
      <mat-icon>close</mat-icon>
    </button>
  `,
  styles: `
    :host {
      margin-left: auto;
      flex: none;
    }
    .cerrar-ventana {
      color: #64748b;
    }
  `,
})
export class CerrarVentana {}
