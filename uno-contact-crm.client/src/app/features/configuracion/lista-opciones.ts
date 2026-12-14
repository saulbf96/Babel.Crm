import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfiguracionService, ListaCampana, OpcionGestionAdmin, TipoLista } from '../../core/configuracion/configuracion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { errorAntesDeGuardar } from './configuracion-reglas';
import { ListaDe } from './lista-de';

interface Edicion {
  id: number | null; // null = nueva
  nombre: string;
  activo: boolean;
}

/**
 * Una pestaña de Configuración para una lista de la promesa de pago (lugares de pago, razones de mora,
 * fuentes de ingreso). Patrón de Configuración: lista de solo lectura + Nuevo / Editar con Guardar +
 * Eliminar con confirmación + avisos (nada se guarda solo).
 */
@Component({
  selector: 'app-lista-opciones',
  imports: [FormsModule, ListaDe, MatButtonModule, MatIconModule, MatCheckboxModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './lista-opciones.html',
  styleUrl: './configuracion.css',
})
export class ListaOpciones {
  readonly tipo = input.required<TipoLista>();
  readonly titulo = input.required<string>();
  readonly explicacion = input('');
  readonly ejemplo = input('');

  private readonly servicio = inject(ConfiguracionService);
  private readonly avisos = inject(AvisosService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  /** Por qué no se guardó: se queda escrito en el panel (el aviso emergente se cerraba solo y parecía que Guardar no hacía nada). */
  protected readonly errorEdicion = signal('');
  protected readonly lista = signal<OpcionGestionAdmin[]>([]);
  /** La campaña en la que se está; solo se edita si la lista es suya. */
  protected readonly de = signal<ListaCampana | null>(null);
  protected readonly editable = computed(() => this.de()?.propia ?? false);
  protected readonly paraElegir = computed(() => this.lista().map((o) => ({ id: o.idOpcion, nombre: o.nombre, activo: o.activo })));
  protected readonly edicion = signal<Edicion | null>(null);
  protected readonly confirmarEliminar = signal<number | null>(null);

  protected abrir(lista: ListaCampana): void {
    this.lista.set([]);
    this.edicion.set(null);
    this.confirmarEliminar.set(null);
    this.de.set(lista);
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    const de = this.de();
    if (!de) return;
    this.cargando.set(true);
    try {
      const lista = await this.servicio.opciones(this.tipo(), de.idCartera);
      if (de === this.de()) this.lista.set(lista); // por si ya eligió otra
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la lista.'));
    } finally {
      if (de === this.de()) this.cargando.set(false);
    }
  }

  protected nuevo(): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: null, nombre: '', activo: true });
  }

  protected editar(o: OpcionGestionAdmin): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: o.idOpcion, nombre: o.nombre, activo: o.activo });
  }

  protected cancelar(): void {
    this.errorEdicion.set('');
    this.edicion.set(null);
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    this.errorEdicion.set('');
    const error = errorAntesDeGuardar(e.nombre, e.id, this.lista().map((o) => ({ id: o.idOpcion, nombreGuardado: o.nombre })), 'de la opción');
    if (error) return this.errorEdicion.set(error);
    const nombre = e.nombre.trim();
    this.guardando.set(true);
    try {
      this.lista.set(await this.servicio.guardarOpcion({ idOpcion: e.id, tipo: this.tipo(), nombre, activo: e.activo, idCartera: this.de()!.idCartera }));
      this.edicion.set(null);
      this.avisos.exito(e.id === null ? `"${nombre}" agregado a ${this.titulo().toLowerCase()}.` : `"${nombre}" actualizado.`);
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar(o: OpcionGestionAdmin): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      this.lista.set(await this.servicio.eliminarOpcion(this.tipo(), o.idOpcion, this.de()!.idCartera));
      if (this.edicion()?.id === o.idOpcion) this.edicion.set(null);
      this.avisos.exito(`"${o.nombre}" eliminado.`);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo eliminar.'));
    } finally {
      this.confirmarEliminar.set(null);
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, porDefecto: string): string {
    if (e instanceof HttpErrorResponse) {
      const cuerpo = e.error as { title?: string; detail?: string; mensaje?: string } | null;
      return cuerpo?.title ?? cuerpo?.detail ?? cuerpo?.mensaje ?? porDefecto;
    }
    return porDefecto;
  }
}
