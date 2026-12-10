import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

export interface DatosAviso {
  /** exito = palomita; aviso = falta un dato o información (azul); error = algo falló (rojo). */
  tipo: 'exito' | 'aviso' | 'error';
  titulo: string;
  mensaje: string;
  duracionMs: number;
}

/** Ventana pequeña al centro con los colores de UNO Contact; se cierra sola (o con un clic). */
@Component({
  selector: 'app-aviso-dialogo',
  imports: [MatIconModule],
  template: `
    <div class="aviso" [class.error]="datos.tipo === 'error'" (click)="cerrar()" role="status">
      <div class="icono">
        <mat-icon>{{ datos.tipo === 'error' ? 'error' : datos.tipo === 'aviso' ? 'info' : 'check_circle' }}</mat-icon>
      </div>
      <div class="texto">
        <h2>{{ datos.titulo }}</h2>
        <p>{{ datos.mensaje }}</p>
      </div>
      <div class="barra"><span [style.animation-duration.ms]="datos.duracionMs"></span></div>
    </div>
  `,
  styles: `
    .aviso {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 20px 22px 22px;
      background: #ffffff;
      border-top: 4px solid #003087;
      cursor: pointer;
      min-width: 300px;
    }
    .icono {
      flex-shrink: 0;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: #e6f5fc;
      color: #009cde;
    }
    .icono mat-icon {
      font-size: 26px;
      width: 26px;
      height: 26px;
    }
    h2 {
      margin: 2px 0 4px;
      font-size: 16px;
      font-weight: 700;
      color: #012169;
    }
    p {
      margin: 0;
      font-size: 14px;
      line-height: 1.45;
      color: #3c4858;
    }
    /* Error: estilo suave (08/12/2026): blanco, título gris oscuro, el rojo solo en el círculo del icono. */
    .error {
      border-top-color: transparent;
    }
    .error .icono {
      background: var(--rojo-suave-claro);
      color: var(--rojo-suave);
    }
    .error h2 {
      color: #212121;
    }
    /* Barra que se va vaciando: cuánto falta para que se cierre sola. */
    .barra {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 3px;
      background: #eef2f7;
    }
    .barra span {
      display: block;
      height: 100%;
      background: #009cde;
      transform-origin: left;
      animation-name: vaciar;
      animation-timing-function: linear;
      animation-fill-mode: forwards;
    }
    .error .barra span {
      background: var(--aviso-rojo-borde);
    }
    .error .barra {
      background: transparent;
    }
    @keyframes vaciar {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }
  `,
})
export class AvisoDialogo implements OnInit, OnDestroy {
  protected readonly datos = inject<DatosAviso>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AvisoDialogo>);
  private temporizador?: ReturnType<typeof setTimeout>;
  protected readonly visible = signal(true);

  ngOnInit(): void {
    this.temporizador = setTimeout(() => this.cerrar(), this.datos.duracionMs);
  }

  ngOnDestroy(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
  }

  protected cerrar(): void {
    this.ref.close();
  }
}
