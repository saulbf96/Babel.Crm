import { CdkDrag, CdkDragEnd, CdkDragHandle } from '@angular/cdk/drag-drop';
import { Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CALCULADORA_EN_CERO, conComas, pulsar, teclaDe } from './calculadora-reglas';

const ANCHO = 280;
const ALTO = 410;
const MARGEN = 16;
/** Lo que ocupa la nota abajo a la derecha: la calculadora sale a su izquierda para no taparla. */
const NOTA = 360 + MARGEN;

/**
 * Calculadora flotante (botón junto a Notas). Vive en el marco, como la nota: sigue al cambiar de pantalla.
 * Solo toma el teclado cuando se le da clic, para no mezclarse con lo que se captura. No guarda nada.
 */
@Component({
  selector: 'app-calculadora',
  imports: [CdkDrag, CdkDragHandle, MatIconModule, MatTooltipModule],
  templateUrl: './calculadora.html',
  styleUrl: './calculadora.css',
  host: { '(window:resize)': 'medir()' },
})
export class Calculadora {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly estado = signal<'abierta' | 'minimizada' | 'cerrada'>('cerrada');
  protected readonly calc = signal(CALCULADORA_EN_CERO);
  protected readonly pantalla = computed(() => this.calc().error || conComas(this.calc().numero));
  protected readonly copiado = signal(false);
  private avisoCopiado?: ReturnType<typeof setTimeout>;

  protected readonly teclas = ['C', '←', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '='];
  protected readonly nombres: Record<string, string> = {
    C: 'Borrar todo',
    '←': 'Borrar el último',
    '%': 'Por ciento',
    '÷': 'Entre',
    '×': 'Por',
    '−': 'Menos',
    '+': 'Más',
    '.': 'Punto',
    '=': 'Igual',
  };

  private readonly ventana = signal({ ancho: window.innerWidth, alto: window.innerHeight });
  private readonly movida = signal<{ x: number; y: number } | null>(null);
  protected readonly lugar = computed(() => {
    const { ancho, alto } = this.ventana();
    const { x, y } = this.movida() ?? { x: ancho - ANCHO - MARGEN - NOTA, y: alto - ALTO - MARGEN };
    return { x: Math.max(0, Math.min(x, ancho - ANCHO)), y: Math.max(0, Math.min(y, alto - ALTO)) };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.avisoCopiado));
  }

  abrir(): void {
    this.estado.set('abierta');
    setTimeout(() => this.elemento.nativeElement.querySelector<HTMLElement>('.calculadora')?.focus());
  }

  protected pulsar(tecla: string): void {
    this.copiado.set(false);
    this.calc.update((c) => pulsar(c, tecla));
  }

  protected teclado(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Enter sobre Copiar, Minimizar o Cerrar es para ese botón.
    if (e.key === 'Enter' && (e.target as HTMLElement).closest('.accion')) return;
    const tecla = teclaDe(e.key);
    if (!tecla) return;
    e.preventDefault();
    e.stopPropagation();
    this.pulsar(tecla);
  }

  protected async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.calc().numero);
    } catch {
      return; // el navegador no dio permiso: no se dice "Copiado"
    }
    this.copiado.set(true);
    clearTimeout(this.avisoCopiado);
    this.avisoCopiado = setTimeout(() => this.copiado.set(false), 2000);
  }

  protected soltar(e: CdkDragEnd): void {
    this.movida.set(e.source.getFreeDragPosition());
  }

  protected medir(): void {
    this.ventana.set({ ancho: window.innerWidth, alto: window.innerHeight });
  }
}
