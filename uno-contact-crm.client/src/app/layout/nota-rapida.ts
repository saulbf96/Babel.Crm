import { CdkDrag, CdkDragEnd, CdkDragHandle } from '@angular/cdk/drag-drop';
import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AvisosService } from '../shared/avisos/avisos.service';
import { COLORES_NOTA, LARGO_NOTA, NotaRapidaService } from './nota-rapida.service';

const ANCHO = 360;
const ALTO = 400;
const MARGEN = 16;

/** Nota flotante tipo sticky note. Vive en el marco (fuera de las rutas): sigue visible al cambiar de pantalla. */
@Component({
  selector: 'app-nota-rapida',
  imports: [CdkDrag, CdkDragHandle, MatIconModule, MatTooltipModule],
  providers: [NotaRapidaService],
  templateUrl: './nota-rapida.html',
  styleUrl: './nota-rapida.css',
  host: {
    '(window:resize)': 'medir()',
    '(window:pagehide)': 'servicio.guardarAlCerrar()',
    '(document:visibilitychange)': 'alCambiarPestana()',
  },
})
export class NotaRapida {
  protected readonly servicio = inject(NotaRapidaService);
  private readonly avisos = inject(AvisosService);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly colores = COLORES_NOTA;
  protected readonly largo = LARGO_NOTA;
  readonly estado = computed(() => this.servicio.nota()?.estado ?? 'cerrada');

  private readonly pantalla = signal({ ancho: window.innerWidth, alto: window.innerHeight });
  /** Donde se dejó, sin salirse de la pantalla; si no se ha movido, abajo a la derecha. */
  protected readonly lugar = computed(() => {
    const { ancho, alto } = this.pantalla();
    const n = this.servicio.nota();
    const x = n?.x ?? ancho - ANCHO - MARGEN;
    const y = n?.y ?? alto - ALTO - MARGEN;
    return { x: Math.max(0, Math.min(x, ancho - ANCHO)), y: Math.max(0, Math.min(y, alto - ALTO)) };
  });

  constructor() {
    void this.servicio.cargar();
  }

  /** Clic en "Notas" de la barra o en la burbuja: abre con el texto intacto y lista para escribir. */
  async abrir(): Promise<void> {
    if (!this.servicio.nota() && !(await this.servicio.cargar())) {
      this.avisos.error('No se pudo abrir tu nota. Intenta de nuevo.');
      return;
    }
    this.servicio.cambiar({ estado: 'abierta', fantasma: false });
    setTimeout(() => this.elemento.nativeElement.querySelector('textarea')?.focus());
  }

  guardarAlSalir(): Promise<void> {
    return this.servicio.guardarAlSalir();
  }

  protected soltar(e: CdkDragEnd): void {
    const { x, y } = e.source.getFreeDragPosition();
    this.servicio.cambiar({ x: Math.round(x), y: Math.round(y) });
  }

  protected medir(): void {
    this.pantalla.set({ ancho: window.innerWidth, alto: window.innerHeight });
  }

  protected alCambiarPestana(): void {
    // Al regresar se trae lo escrito en otra pestaña o equipo.
    if (document.visibilityState === 'visible') void this.servicio.cargar();
    else void this.servicio.guardar();
  }
}
