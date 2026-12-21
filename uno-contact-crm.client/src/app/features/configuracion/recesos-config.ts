import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfiguracionService, ListaCampana, TipoRecesoAdmin } from '../../core/configuracion/configuracion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { errorAntesDeGuardar } from './configuracion-reglas';
import { ListaDe } from './lista-de';

interface Edicion {
  id: number | null; // null = nuevo
  nombre: string;
  minutos: number | null;
  activo: boolean;
}

/**
 * Configuración → Recesos de la campaña en la que se está. Patrón de Configuración (regla del usuario 01/12/2026: nada se guarda solo):
 * lista de solo lectura + Nuevo / Editar en panel con Cancelar y Guardar + Eliminar con confirmación + avisos.
 */
@Component({
  selector: 'app-recesos-config',
  imports: [FormsModule, ListaDe, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './recesos-config.html',
  styleUrl: './configuracion.css',
})
export class RecesosConfig {
  private readonly servicio = inject(ConfiguracionService);
  private readonly avisos = inject(AvisosService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  /** Por qué no se guardó: se queda escrito en el panel (el aviso emergente se cerraba solo y parecía que Guardar no hacía nada). */
  protected readonly errorEdicion = signal('');
  protected readonly lista = signal<TipoRecesoAdmin[]>([]);
  /** La campaña en la que se está; solo se edita si la lista es suya. */
  protected readonly de = signal<ListaCampana | null>(null);
  protected readonly editable = computed(() => this.de()?.propia ?? false);
  protected readonly paraElegir = computed(() =>
    this.lista().map((r) => ({ id: r.idTipoReceso, nombre: `${r.nombre} (${r.minutosMaximo} min)`, activo: r.activo })),
  );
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
      const lista = await this.servicio.tiposReceso(de.idCartera);
      if (de === this.de()) this.lista.set(lista); // por si ya eligió otra
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los recesos.'));
    } finally {
      if (de === this.de()) this.cargando.set(false);
    }
  }

  protected nuevo(): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: null, nombre: '', minutos: 15, activo: true });
  }

  protected editar(r: TipoRecesoAdmin): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: r.idTipoReceso, nombre: r.nombre, minutos: r.minutosMaximo, activo: r.activo });
  }

  protected cancelar(): void {
    this.errorEdicion.set('');
    this.edicion.set(null);
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    this.errorEdicion.set('');
    const error = errorAntesDeGuardar(
      e.nombre,
      e.id,
      this.lista().map((r) => ({ id: r.idTipoReceso, nombreGuardado: r.nombre })),
      'del receso',
      e.minutos,
    );
    if (error) return this.errorEdicion.set(error);
    const nombre = e.nombre.trim();
    this.guardando.set(true);
    try {
      this.lista.set(
        await this.servicio.guardarTipoReceso({
          idTipoReceso: e.id,
          nombre,
          minutosMaximo: Number(e.minutos),
          activo: e.activo,
          idCartera: this.de()!.idCartera,
        }),
      );
      this.edicion.set(null);
      this.avisos.exito(e.id === null ? `Receso "${nombre}" creado.` : `Receso "${nombre}" actualizado.`);
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar el receso.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar(r: TipoRecesoAdmin): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      this.lista.set(await this.servicio.eliminarTipoReceso(r.idTipoReceso, this.de()!.idCartera));
      if (this.edicion()?.id === r.idTipoReceso) this.edicion.set(null);
      this.avisos.exito(`Receso "${r.nombre}" eliminado.`);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo eliminar el receso.'));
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
