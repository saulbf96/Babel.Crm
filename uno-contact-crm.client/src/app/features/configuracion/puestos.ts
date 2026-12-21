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

interface PuestoAdmin {
  idPuesto: number;
  nombre: string;
  activo: boolean;
  empleados: number;
}

interface Edicion {
  idPuesto: number | null; // null = nuevo
  nombre: string;
  activo: boolean;
  empleados: number;
}

/** "EJECUTIVO TELEFONICO" → "Ejecutivo telefonico" (en la base se guardan en mayúsculas, como BABEL). */
export function nombrePuesto(texto: string): string {
  const t = (texto ?? '').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Configuración → Puestos (01/12/2026): los puestos de la empresa (dato de RH; el acceso lo da el perfil).
 * Con botón Guardar y avisos. Desactivar = ya no sale en el alta (quien lo tiene lo conserva).
 * Eliminar = si nadie lo ha tenido se borra; si sí, se oculta y se queda para los reportes.
 */
@Component({
  selector: 'app-puestos',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './puestos.html',
  styleUrl: './configuracion.css',
})
export class Puestos implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);

  protected readonly nombrePuesto = nombrePuesto;
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  /** Por qué no se guardó: se queda escrito en el panel (el aviso emergente se cerraba solo y parecía que Guardar no hacía nada). */
  protected readonly errorEdicion = signal('');
  protected readonly puestos = signal<PuestoAdmin[]>([]);
  protected readonly edicion = signal<Edicion | null>(null);
  protected readonly confirmarEliminar = signal<number | null>(null);

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.puestos.set(await firstValueFrom(this.http.get<PuestoAdmin[]>('/api/configuracion/puestos')));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los puestos.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected nuevo(): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ idPuesto: null, nombre: '', activo: true, empleados: 0 });
  }

  protected editar(p: PuestoAdmin): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ idPuesto: p.idPuesto, nombre: nombrePuesto(p.nombre), activo: p.activo, empleados: p.empleados });
  }

  protected cancelar(): void {
    this.errorEdicion.set('');
    this.edicion.set(null);
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    this.errorEdicion.set('');
    const nombre = e.nombre.trim();
    if (!nombre) return this.errorEdicion.set('Escribe el nombre del puesto.');
    if (this.puestos().some((p) => p.idPuesto !== e.idPuesto && p.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.errorEdicion.set(`Ya existe el puesto "${nombre}".`);

    this.guardando.set(true);
    try {
      this.puestos.set(
        await firstValueFrom(
          this.http.post<PuestoAdmin[]>('/api/configuracion/puestos', { idPuesto: e.idPuesto, nombre, activo: e.activo }),
        ),
      );
      this.edicion.set(null);
      this.avisos.exito(
        e.idPuesto === null
          ? `Puesto "${nombre}" creado. Ya aparece en el alta de empleados.`
          : `Puesto "${nombre}" actualizado.${!e.activo ? ' Ya no aparece en el alta; quien lo tiene lo conserva.' : ''}`,
      );
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar el puesto.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected async eliminar(p: PuestoAdmin): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      this.puestos.set(await firstValueFrom(this.http.delete<PuestoAdmin[]>(`/api/configuracion/puestos/${p.idPuesto}`)));
      if (this.edicion()?.idPuesto === p.idPuesto) this.edicion.set(null);
      this.avisos.exito(`Puesto "${nombrePuesto(p.nombre)}" eliminado.`);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo eliminar el puesto.'));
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
