import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { errorAntesDeGuardar } from './configuracion-reglas';

interface TipoReceso {
  idTipoReceso: number;
  nombre: string;
  minutosMaximo: number;
  activo: boolean;
  usos: number;
}

interface Edicion {
  id: number | null; // null = nuevo
  nombre: string;
  minutos: number | null;
  activo: boolean;
}

/**
 * Configuración → Recesos. Patrón de Configuración (regla del usuario 01/12/2026: nada se guarda solo):
 * lista de solo lectura + Nuevo / Editar en panel con Cancelar y Guardar + Eliminar con confirmación + avisos.
 */
@Component({
  selector: 'app-recesos-config',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './recesos-config.html',
  styleUrl: './configuracion.css',
})
export class RecesosConfig implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly lista = signal<TipoReceso[]>([]);
  protected readonly edicion = signal<Edicion | null>(null);
  protected readonly confirmarEliminar = signal<number | null>(null);

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.lista.set(await firstValueFrom(this.http.get<TipoReceso[]>('/api/configuracion/tipos-receso')));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los recesos.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected nuevo(): void {
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: null, nombre: '', minutos: 15, activo: true });
  }

  protected editar(r: TipoReceso): void {
    this.confirmarEliminar.set(null);
    this.edicion.set({ id: r.idTipoReceso, nombre: r.nombre, minutos: r.minutosMaximo, activo: r.activo });
  }

  protected cancelar(): void {
    this.edicion.set(null);
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    const error = errorAntesDeGuardar(
      e.nombre,
      e.id,
      this.lista().map((r) => ({ id: r.idTipoReceso, nombreGuardado: r.nombre })),
      'del receso',
      e.minutos,
    );
    if (error) return this.avisos.aviso(error);
    const nombre = e.nombre.trim();
    this.guardando.set(true);
    try {
      this.lista.set(
        await firstValueFrom(
          this.http.post<TipoReceso[]>('/api/configuracion/tipos-receso', {
            idTipoReceso: e.id,
            nombre,
            minutosMaximo: Number(e.minutos),
            activo: e.activo,
          }),
        ),
      );
      this.edicion.set(null);
      this.avisos.exito(e.id === null ? `Receso "${nombre}" creado.` : `Receso "${nombre}" actualizado.`);
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar el receso.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar(r: TipoReceso): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      this.lista.set(await firstValueFrom(this.http.delete<TipoReceso[]>(`/api/configuracion/tipos-receso/${r.idTipoReceso}`)));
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
