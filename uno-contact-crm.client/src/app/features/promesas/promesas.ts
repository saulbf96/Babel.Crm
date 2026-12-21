import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { EstatusPromesa, PromesaAdmin, PromesasService, TipoRegistro } from '../../core/promesas/promesas.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { PAGINADOR_EN_ESPANOL, Paginacion, TAMANOS_PAGINA } from '../../shared/paginacion/paginacion';

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 500;

/** Cuánto esperar a que deje de escribir antes de buscar en el servidor. */
const ESPERA_BUSQUEDA_MS = 350;

/**
 * Promesas y negociaciones (07/12/2026): ver las promesas de la campaña y cancelarlas con motivo.
 * Cancelar no borra: la promesa queda CANCELADA con quién, cuándo y por qué, y la cuenta ya admite otra promesa.
 * Si la promesa es el primer pago de una negociación, se cancela la negociación completa.
 * Son muchas (miles): el filtro y la búsqueda van al servidor (máximo 500 renglones).
 */
@Component({
  selector: 'app-promesas',
  imports: [
    CerrarVentana,
    CurrencyPipe,
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTableModule,
  ],
  providers: [PAGINADOR_EN_ESPANOL],
  templateUrl: './promesas.html',
  styleUrl: './promesas.css',
})
export class Promesas {
  private readonly servicio = inject(PromesasService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly cartera = this.sesion.cartera;
  /** ROOT ve y cancela en todas las campañas. */
  protected readonly esRoot = this.sesion.esRoot;
  protected readonly cargando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly promesas = signal<PromesaAdmin[]>([]);
  protected readonly estatus = signal<EstatusPromesa>('Activas');
  protected readonly tipo = signal<TipoRegistro>('Todo');
  protected readonly buscar = signal('');
  protected readonly limite = 500;

  protected readonly columnas = computed(() => [
    'num',
    'cuenta',
    ...(this.esRoot() ? ['campana'] : []),
    'gestor',
    'monto',
    'fecha',
    'tipo',
    'estatus',
    'acciones',
  ]);

  protected readonly pag = new Paginacion(this.promesas);
  protected readonly tamanos = TAMANOS_PAGINA;

  private readonly plantilla = viewChild.required<TemplateRef<unknown>>('dlgCancelar');
  private ventana?: MatDialogRef<unknown>;
  protected readonly seleccionada = signal<PromesaAdmin | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly motivoMin = MOTIVO_MIN;
  protected readonly motivoMax = MOTIVO_MAX;
  protected readonly formulario = this.fb.group({
    motivo: ['', [Validators.required, Validators.minLength(MOTIVO_MIN), Validators.maxLength(MOTIVO_MAX)]],
  });

  private espera?: ReturnType<typeof setTimeout>;
  /** Para ignorar respuestas viejas si el usuario cambió el filtro mientras se buscaba. */
  private consulta = 0;

  constructor() {
    void this.cargar();
    // Al regresar a la pestaña se recarga en segundo plano (pudieron registrar promesas nuevas).
    const alVolver = () => {
      if (document.visibilityState === 'visible' && !this.cargando() && !this.seleccionada()) void this.cargar(true);
    };
    document.addEventListener('visibilitychange', alVolver);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', alVolver);
      clearTimeout(this.espera);
    });
  }

  /** @param silencioso true = sin barra de progreso y sin regresar a la página 1. */
  protected async cargar(silencioso = false): Promise<void> {
    const n = ++this.consulta;
    if (!silencioso) this.cargando.set(true);
    const pagina = this.pag.indice();
    try {
      const lista = await this.servicio.consultar(this.estatus(), this.tipo(), this.buscar());
      if (n !== this.consulta) return;
      this.promesas.set(lista);
      if (silencioso) this.pag.indice.set(pagina);
      else this.pag.reiniciar();
    } catch {
      if (n === this.consulta) this.avisos.error('No se pudieron cargar las promesas.', 5000);
    } finally {
      if (n === this.consulta) this.cargando.set(false);
    }
  }

  protected filtrar(valor: string): void {
    this.buscar.set(valor ?? '');
    clearTimeout(this.espera);
    this.espera = setTimeout(() => void this.cargar(), ESPERA_BUSQUEDA_MS);
  }

  protected cambiarEstatus(valor: EstatusPromesa): void {
    this.estatus.set(valor);
    clearTimeout(this.espera);
    void this.cargar();
  }

  protected cambiarTipo(valor: TipoRegistro): void {
    this.tipo.set(valor);
    clearTimeout(this.espera);
    void this.cargar();
  }

  /** Para la tabla: una promesa o una negociación de BABEL (no comparten id). */
  protected clave(p: PromesaAdmin): string {
    return p.idPromesa !== null ? `p${p.idPromesa}` : `n${p.idNegociacion}`;
  }

  protected abrir(p: PromesaAdmin): void {
    this.seleccionada.set(p);
    this.error.set(null);
    this.formulario.reset({ motivo: '' });
    this.ventana = this.dialogo.open(this.plantilla(), {
      width: '640px',
      maxWidth: '95vw',
      maxHeight: '90vh',
      disableClose: true,
      autoFocus: 'first-tabbable',
      panelClass: 'ventana-suave',
    });
    this.ventana.afterClosed().subscribe(() => {
      this.seleccionada.set(null);
      this.error.set(null);
    });
  }

  protected cerrar(): void {
    this.ventana?.close();
  }

  protected async confirmar(): Promise<void> {
    const p = this.seleccionada();
    if (!p || this.guardando()) return;
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.error.set(null);
    try {
      const motivo = this.formulario.getRawValue().motivo.trim();
      if (p.idPromesa !== null) await this.servicio.cancelar(p.idPromesa, motivo);
      else await this.servicio.cancelarNegociacion(p.idNegociacion!, motivo);
      const que = !p.idNegociacion ? 'La promesa' : p.numeroPagos ? `La negociación de ${p.numeroPagos} pagos` : 'La negociación';
      this.avisos.exito(`${que} de la cuenta ${p.numeroCuenta} quedó cancelada.`, 5000);
      this.cerrar();
      await this.cargar(true);
    } catch (err) {
      this.error.set(
        err instanceof HttpErrorResponse && err.status === 400 && err.error?.title
          ? err.error.title
          : 'No se pudo cancelar. Intenta de nuevo.',
      );
    } finally {
      this.guardando.set(false);
    }
  }

  /** "NO CONTESTA > PROMESA" -> "No contesta › Promesa". */
  protected bonito(texto: string | null): string {
    if (!texto) return '—';
    return texto
      .split(' > ')
      .map((x) => x.trim().toLowerCase())
      .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
      .join(' › ');
  }
}
