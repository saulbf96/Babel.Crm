import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Cartera } from '../../core/catalogos/catalogos.models';
import { PersonalCartera } from '../../core/carteras/carteras.models';
import { CarterasService } from '../../core/carteras/carteras.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { PAGINADOR_EN_ESPANOL, Paginacion, TAMANOS_PAGINA } from '../../shared/paginacion/paginacion';

/** Minúsculas y sin acentos, para buscar sin importar cómo se escriba. */
function normalizar(texto: string): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Asignación de cartera (antes "Asignar personal a cartera"; FRM_ASIGNARPERSONAL de BABEL ADMINISTRATIVO).
 * Cambia la campaña PRINCIPAL de uno o varios empleados. Reglas del usuario (28/11/2026):
 * solo empleados de la campaña en la que estoy (para otra, "Cambia cartera"); destino: cualquier campaña;
 * con cuentas asignadas no se puede (se hace antes
 * de la carga de asignaciones); la principal anterior se quita; sin préstamo a operativo.
 */
@Component({
  selector: 'app-asignar-personal',
  imports: [
    CerrarVentana,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTableModule,
    MatTooltipModule,
  ],
  providers: [PAGINADOR_EN_ESPANOL],
  templateUrl: './asignar-personal.html',
  styleUrl: './asignar-personal.css',
})
export class AsignarPersonal {
  private readonly carterasService = inject(CarterasService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  private readonly plantillaConfirmar = viewChild.required<TemplateRef<unknown>>('dlgConfirmar');
  private ventana?: MatDialogRef<unknown>;

  /** Empleados de mis campañas (se cargan una vez; la búsqueda es local). */
  protected readonly todos = signal<PersonalCartera[]>([]);
  /** Campañas a las que puedo mandar: cualquiera activa (el origen sí se limita a las mías). */
  protected readonly carteras = signal<Cartera[]>([]);
  protected readonly texto = signal('');
  protected readonly destino = signal(0);
  protected readonly seleccionados = signal<ReadonlySet<number>>(new Set());
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly busco = signal(false);
  /** Campaña de la sesión: solo se ve y se mueve a su gente (para otra, "Cambia cartera"). */
  protected readonly campanaActual = computed(() => this.sesion.sesion()?.cartera ?? '');
  /** ROOT ve a la gente de TODAS las campañas (30/11/2026) y puede filtrar por campaña de origen. */
  protected readonly esRoot = this.sesion.esRoot;
  /** Filtro "Ver gente de" (solo ROOT): 0 = todas. */
  protected readonly origen = signal(0);
  /** Campañas que tienen gente en la lista (para el filtro de ROOT), en orden alfabético. */
  protected readonly campanasConGente = computed(() => {
    const m = new Map<number, string>();
    for (const p of this.todos()) m.set(p.idCartera, p.cartera);
    return [...m].map(([idCartera, nombre]) => ({ idCartera, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  });

  protected readonly filtrados = computed(() => {
    const palabras = normalizar(this.texto()).split(/\s+/).filter(Boolean);
    const origen = this.origen();
    return this.todos().filter((p) => {
      if (origen && p.idCartera !== origen) return false;
      const t = normalizar([p.nombreCompleto, p.usuario, p.puesto, p.cartera, p.adicionales].filter(Boolean).join(' '));
      return palabras.every((x) => t.includes(x));
    });
  });

  protected readonly pag = new Paginacion(this.filtrados);
  protected readonly tamanos = TAMANOS_PAGINA;
  protected readonly columnas = ['seleccion', 'num', 'usuario', 'nombre', 'puesto', 'cartera', 'cuentas', 'adicionales'];

  protected readonly nombreDestino = computed(
    () => this.carteras().find((c) => c.idCartera === this.destino())?.nombre ?? '',
  );

  /** Se puede marcar si no tiene cuentas y no está ya en la campaña destino. */
  protected puedeMarcar(p: PersonalCartera): boolean {
    return p.cuentas === 0 && p.idCartera !== this.destino();
  }

  protected motivoNoMarcar(p: PersonalCartera): string {
    if (p.cuentas > 0)
      return `Tiene ${p.cuentas.toLocaleString('es-MX')} cuenta(s) asignada(s) en ${p.cartera}: el cambio se hace antes de la carga de asignaciones.`;
    if (p.idCartera === this.destino()) return `Ya está en ${p.cartera}.`;
    return '';
  }

  /** Marcados que siguen siendo válidos (si cambia el destino, se descartan los que ya están ahí). */
  protected readonly elegidos = computed(() => {
    const sel = this.seleccionados();
    return this.todos().filter((p) => sel.has(p.idEmpleado) && this.puedeMarcar(p));
  });

  private readonly marcablesVisibles = computed(() => this.filtrados().filter((p) => this.puedeMarcar(p)));
  protected readonly todosMarcados = computed(() => {
    const m = this.marcablesVisibles();
    return m.length > 0 && m.every((p) => this.seleccionados().has(p.idEmpleado));
  });
  protected readonly algunosMarcados = computed(
    () => !this.todosMarcados() && this.marcablesVisibles().some((p) => this.seleccionados().has(p.idEmpleado)),
  );

  constructor() {
    void this.inicializar();
  }

  private async inicializar(): Promise<void> {
    try {
      const [carteras] = await Promise.all([this.carterasService.destinos(), this.cargar()]);
      this.carteras.set(carteras);
    } catch {
      this.avisos.error('No se pudieron cargar las campañas.');
    }
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.todos.set(await this.carterasService.personal());
      this.busco.set(true);
    } catch (e) {
      this.avisos.error(this.mensajeDeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  protected filtrar(valor: string): void {
    this.texto.set(valor ?? '');
    this.pag.reiniciar();
  }

  protected marcado(p: PersonalCartera): boolean {
    return this.seleccionados().has(p.idEmpleado) && this.puedeMarcar(p);
  }

  protected alternar(p: PersonalCartera): void {
    if (!this.puedeMarcar(p)) return;
    const s = new Set(this.seleccionados());
    if (s.has(p.idEmpleado)) s.delete(p.idEmpleado);
    else s.add(p.idEmpleado);
    this.seleccionados.set(s);
  }

  /** Marca o desmarca a todos los que se ven (solo los que se pueden mover). */
  protected alternarTodos(): void {
    const s = new Set(this.seleccionados());
    const marcar = !this.todosMarcados();
    for (const p of this.marcablesVisibles()) {
      if (marcar) s.add(p.idEmpleado);
      else s.delete(p.idEmpleado);
    }
    this.seleccionados.set(s);
  }

  /** Abre la confirmación: a quién, de dónde a dónde. */
  protected confirmar(): void {
    if (!this.destino()) {
      this.avisos.error('Elige la campaña destino.', 4000, 'Falta la campaña destino');
      return;
    }
    if (this.elegidos().length === 0) {
      this.avisos.error('Marca al menos un empleado.', 4000, 'No hay empleados marcados');
      return;
    }
    this.ventana = this.dialogo.open(this.plantillaConfirmar(), {
      width: '620px',
      maxWidth: '95vw',
      maxHeight: '90vh',
      disableClose: true,
      autoFocus: 'first-tabbable',
    });
  }

  protected cancelar(): void {
    this.ventana?.close();
  }

  protected async asignar(): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      const r = await this.carterasService.asignar(this.destino(), this.elegidos().map((p) => p.idEmpleado));
      this.ventana?.close();
      this.avisos.exito(r.mensaje, 5000, 'Campaña cambiada');
      this.seleccionados.set(new Set());
      await this.cargar();
    } catch (e) {
      this.avisos.error(this.mensajeDeError(e), 8000);
    } finally {
      this.guardando.set(false);
    }
  }

  private mensajeDeError(e: unknown): string {
    if (e instanceof HttpErrorResponse) return e.error?.title ?? 'No se pudo completar la operación.';
    return 'No hay comunicación con el servidor.';
  }
}
