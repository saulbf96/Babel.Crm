import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfiguracionService, OpcionGestionAdmin, TipoLista } from '../../core/configuracion/configuracion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { errorAntesDeGuardar, fusionarFilas } from './configuracion-reglas';

interface FilaOpcion {
  id: number;
  nombre: string;
  activo: boolean;
  usos: number;
  guardado: OpcionGestionAdmin;
}

function aFila(o: OpcionGestionAdmin): FilaOpcion {
  return { id: o.idOpcion, nombre: o.nombre, activo: o.activo, usos: o.usos, guardado: o };
}

/**
 * Una pestaña de Configuración para una lista de la captura de promesa (lugares de pago,
 * razones de mora, fuentes de ingreso). Se guarda sola: la casilla Activo al marcarla, y el
 * nombre al salir del campo o con Enter (Esc regresa a como estaba). Sin botones Guardar/Deshacer.
 */
@Component({
  selector: 'app-lista-opciones',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatCheckboxModule, MatProgressBarModule, MatTooltipModule],
  templateUrl: './lista-opciones.html',
  styleUrl: './configuracion.css',
})
export class ListaOpciones implements OnInit {
  readonly tipo = input.required<TipoLista>();
  readonly titulo = input.required<string>();
  readonly explicacion = input('');
  readonly ejemplo = input('');

  private readonly servicio = inject(ConfiguracionService);
  private readonly avisos = inject(AvisosService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly filas = signal<FilaOpcion[]>([]);
  protected readonly confirmarEliminar = signal<number | null>(null);
  /** Fila que se acaba de guardar (muestra "✓ Guardado" un momento). */
  protected readonly guardadoReciente = signal<number | null>(null);
  protected nuevoNombre = '';

  /** Los guardados van en fila, uno tras otro (clic rápido en varias casillas no se pisa). */
  private cola: Promise<unknown> = Promise.resolve();
  private temporizador?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.filas.set((await this.servicio.opciones(this.tipo())).map(aFila));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la lista.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiado(f: FilaOpcion): boolean {
    return f.nombre.trim() !== f.guardado.nombre || f.activo !== f.guardado.activo;
  }

  /** Esc: regresa la fila a lo guardado. */
  protected deshacer(f: FilaOpcion): void {
    this.filas.update((l) => l.map((x) => (x.id === f.id ? aFila(x.guardado) : x)));
  }

  protected cambiarActivo(f: FilaOpcion, activo: boolean): void {
    f.activo = activo;
    this.guardarSiCambio(f);
  }

  /** Se llama al salir del campo, con Enter o al marcar la casilla. */
  protected guardarSiCambio(f: FilaOpcion): void {
    const id = f.id;
    this.encolar(async () => {
      const fila = this.filas().find((x) => x.id === id);
      if (!fila || !this.cambiado(fila)) return;
      const error = errorAntesDeGuardar(
        fila.nombre,
        id,
        this.filas().map((x) => ({ id: x.id, nombreGuardado: x.guardado.nombre })),
        'de la opción',
      );
      if (error) {
        this.avisos.aviso(error);
        this.deshacer(fila);
        return;
      }
      try {
        this.aplicar(await this.servicio.guardarOpcion({ idOpcion: id, tipo: this.tipo(), nombre: fila.nombre, activo: fila.activo }), id);
        this.marcarGuardado(id);
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
        this.deshacer(fila);
      }
    });
  }

  protected eliminar(f: FilaOpcion): void {
    const id = f.id;
    this.encolar(async () => {
      try {
        this.aplicar(await this.servicio.eliminarOpcion(this.tipo(), id), id);
        this.avisos.exito('Opción eliminada.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo eliminar.'));
      } finally {
        this.confirmarEliminar.set(null);
      }
    });
  }

  protected agregar(): void {
    const nombre = this.nuevoNombre;
    const error = errorAntesDeGuardar(
      nombre,
      null,
      this.filas().map((x) => ({ id: x.id, nombreGuardado: x.guardado.nombre })),
      'de la opción',
    );
    if (error) {
      this.avisos.aviso(error);
      return;
    }
    this.encolar(async () => {
      try {
        this.aplicar(await this.servicio.guardarOpcion({ idOpcion: null, tipo: this.tipo(), nombre, activo: true }), null);
        this.nuevoNombre = '';
        this.avisos.exito('Opción agregada.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo agregar.'));
      }
    });
  }

  /** Solo la fila guardada/eliminada toma lo del servidor; las demás conservan lo que se está editando. */
  private aplicar(lista: OpcionGestionAdmin[], idGuardado: number | null): void {
    this.filas.update((actuales) => fusionarFilas(actuales, lista.map(aFila), (x) => this.cambiado(x), idGuardado));
  }

  private encolar(trabajo: () => Promise<void>): void {
    this.cola = this.cola.then(async () => {
      this.guardando.set(true);
      try {
        await trabajo();
      } finally {
        this.guardando.set(false);
      }
    });
  }

  private marcarGuardado(id: number): void {
    this.guardadoReciente.set(id);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.guardadoReciente.set(null), 2000);
  }

  private mensaje(e: unknown, porDefecto: string): string {
    if (e instanceof HttpErrorResponse) {
      const cuerpo = e.error as { title?: string; detail?: string; mensaje?: string } | null;
      return cuerpo?.title ?? cuerpo?.detail ?? cuerpo?.mensaje ?? porDefecto;
    }
    return porDefecto;
  }
}
