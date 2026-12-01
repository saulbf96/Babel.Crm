import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfiguracionService, TipoRecesoAdmin } from '../../core/configuracion/configuracion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { errorAntesDeGuardar, fusionarFilas } from './configuracion-reglas';
import { ListaOpciones } from './lista-opciones';
import { ResultadosGenerales } from './resultados-generales';

/** Fila editable: lo que el usuario está escribiendo + lo que hay guardado. */
interface FilaReceso {
  id: number;
  nombre: string;
  minutos: number;
  activo: boolean;
  usos: number;
  guardado: TipoRecesoAdmin;
}

function aFila(t: TipoRecesoAdmin): FilaReceso {
  return { id: t.idTipoReceso, nombre: t.nombre, minutos: t.minutosMaximo, activo: t.activo, usos: t.usos, guardado: t };
}

/**
 * Administración → Configuración (01/12/2026): catálogos generales en pestañas, para que el menú
 * no crezca con una pantalla por catálogo. Lo que es de cada campaña (layout, resultados) vive en Campañas.
 * Pestañas: Recesos (nombre y minutos permitidos) y las listas de la promesa de pago
 * (lugares de pago, razones de mora, fuentes de ingreso; en BABEL eran texto libre).
 * Se guarda solo: la casilla Activo al marcarla; nombre y minutos al salir del campo o con Enter
 * (Esc regresa a como estaba). Eliminar: lo usado queda guardado por dentro para los reportes.
 */
@Component({
  selector: 'app-configuracion',
  imports: [FormsModule, ListaOpciones, ResultadosGenerales, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTabsModule, MatTooltipModule],
  templateUrl: './configuracion.html',
  styleUrl: './configuracion.css',
})
export class Configuracion {
  private readonly servicio = inject(ConfiguracionService);
  private readonly avisos = inject(AvisosService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly recesos = signal<FilaReceso[]>([]);
  protected readonly confirmarEliminar = signal<number | null>(null);
  /** Fila que se acaba de guardar (muestra "✓ Guardado" un momento). */
  protected readonly guardadoReciente = signal<number | null>(null);
  protected nuevoNombre = '';
  protected nuevoMinutos: number | null = null;

  /** Los guardados van en fila, uno tras otro (clic rápido en varias casillas no se pisa). */
  private cola: Promise<unknown> = Promise.resolve();
  private temporizador?: ReturnType<typeof setTimeout>;

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.recesos.set((await this.servicio.tiposReceso()).map(aFila));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la configuración.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiado(f: FilaReceso): boolean {
    return f.nombre.trim() !== f.guardado.nombre || Number(f.minutos) !== f.guardado.minutosMaximo || f.activo !== f.guardado.activo;
  }

  /** Esc: regresa la fila a lo guardado. */
  protected deshacer(f: FilaReceso): void {
    this.recesos.update((l) => l.map((x) => (x.id === f.id ? aFila(x.guardado) : x)));
  }

  protected cambiarActivo(f: FilaReceso, activo: boolean): void {
    f.activo = activo;
    this.guardarSiCambio(f);
  }

  /** Se llama al salir del campo, con Enter o al marcar la casilla. */
  protected guardarSiCambio(f: FilaReceso): void {
    const id = f.id;
    this.encolar(async () => {
      const fila = this.recesos().find((x) => x.id === id);
      if (!fila || !this.cambiado(fila)) return;
      const error = errorAntesDeGuardar(fila.nombre, id, this.existentes(), 'del receso', fila.minutos);
      if (error) {
        this.avisos.aviso(error);
        this.deshacer(fila);
        return;
      }
      try {
        const lista = await this.servicio.guardarTipoReceso({
          idTipoReceso: id,
          nombre: fila.nombre,
          minutosMaximo: Number(fila.minutos),
          activo: fila.activo,
        });
        this.aplicar(lista, id);
        this.marcarGuardado(id);
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
        this.deshacer(fila);
      }
    });
  }

  protected eliminar(f: FilaReceso): void {
    const id = f.id;
    this.encolar(async () => {
      try {
        this.aplicar(await this.servicio.eliminarTipoReceso(id), id);
        this.avisos.exito('Receso eliminado.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo eliminar.'));
      } finally {
        this.confirmarEliminar.set(null);
      }
    });
  }

  protected agregar(): void {
    const nombre = this.nuevoNombre;
    const minutos = this.nuevoMinutos;
    const error = errorAntesDeGuardar(nombre, null, this.existentes(), 'del receso', minutos);
    if (error) {
      this.avisos.aviso(error);
      return;
    }
    this.encolar(async () => {
      try {
        const lista = await this.servicio.guardarTipoReceso({
          idTipoReceso: null,
          nombre,
          minutosMaximo: Number(minutos),
          activo: true,
        });
        this.aplicar(lista, null);
        this.nuevoNombre = '';
        this.nuevoMinutos = null;
        this.avisos.exito('Receso agregado.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo agregar.'));
      }
    });
  }

  private existentes(): { id: number; nombreGuardado: string }[] {
    return this.recesos().map((r) => ({ id: r.id, nombreGuardado: r.guardado.nombre }));
  }

  /** Solo la fila guardada/eliminada toma lo del servidor; las demás conservan lo que se está editando. */
  private aplicar(lista: TipoRecesoAdmin[], idGuardado: number | null): void {
    this.recesos.update((actuales) => fusionarFilas(actuales, lista.map(aFila), (x) => this.cambiado(x), idGuardado));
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
