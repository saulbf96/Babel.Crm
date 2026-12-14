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
import { OpcionPermiso, PermisosService } from '../../core/permisos/permisos.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { PermisosEditor } from '../../shared/permisos-editor/permisos-editor';

interface PerfilAdmin {
  idPerfil: number;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  usuarios: number;
  permisos: string[];
}

/** Lo que se está capturando en el panel de Editar / Nuevo perfil. */
interface Edicion {
  idPerfil: number | null; // null = nuevo
  nombre: string;
  descripcion: string;
  activo: boolean;
  permisos: string[];
  usuarios: number;
}

/**
 * Configuración → Perfiles (01/12/2026). Qué puede hacer cada persona: cada perfil trae sus permisos y al dar
 * de alta a alguien se le elige su perfil. Con botón Guardar (un cambio afecta a todas las personas del
 * perfil) y mensajes de creado / actualizado / eliminado. Quien no es ROOT solo pone o quita lo que él tiene.
 */
@Component({
  selector: 'app-perfiles',
  imports: [FormsModule, MatButtonModule, NgTemplateOutlet, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, PermisosEditor],
  templateUrl: './perfiles.html',
  styleUrl: './configuracion.css',
})
export class Perfiles implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);
  private readonly permisosService = inject(PermisosService);
  private readonly sesion = inject(SesionService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  /** Por qué no se guardó: se queda escrito en el panel (el aviso emergente se cerraba solo y parecía que Guardar no hacía nada). */
  protected readonly errorEdicion = signal('');
  protected readonly perfiles = signal<PerfilAdmin[]>([]);
  protected readonly opciones = signal<OpcionPermiso[]>([]);
  protected readonly editables = this.sesion.permisosQuePuedeDar();
  protected readonly confirmarEliminar = signal<number | null>(null);

  /** Panel abierto (null = ninguno). */
  protected readonly edicion = signal<Edicion | null>(null);

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [lista, opciones] = await Promise.all([
        firstValueFrom(this.http.get<PerfilAdmin[]>('/api/configuracion/perfiles')),
        this.permisosService.catalogo(),
      ]);
      this.opciones.set(opciones);
      this.perfiles.set(lista);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los perfiles.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected cuantos(p: PerfilAdmin): number {
    return p.permisos.filter((c) => c !== 'inicio').length;
  }

  // ---------------- Editar / Nuevo
  protected nuevo(): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({ idPerfil: null, nombre: '', descripcion: '', activo: true, permisos: [], usuarios: 0 });
  }

  protected editar(p: PerfilAdmin): void {
    this.errorEdicion.set('');
    this.confirmarEliminar.set(null);
    this.edicion.set({
      idPerfil: p.idPerfil,
      nombre: p.nombre,
      descripcion: p.descripcion ?? '',
      activo: p.activo,
      permisos: p.permisos.filter((c) => c !== 'inicio'),
      usuarios: p.usuarios,
    });
  }

  protected cancelar(): void {
    this.errorEdicion.set('');
    this.edicion.set(null);
  }

  protected cambiarPermisos(permisos: string[]): void {
    this.edicion.update((e) => (e ? { ...e, permisos } : e));
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    this.errorEdicion.set('');
    const nombre = e.nombre.trim();
    if (!nombre) return this.errorEdicion.set('Escribe el nombre del perfil.');
    if (this.perfiles().some((p) => p.idPerfil !== e.idPerfil && p.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.errorEdicion.set(`Ya existe el perfil "${nombre}".`);
    if (!e.activo && e.usuarios > 0)
      return this.errorEdicion.set(
        `${e.usuarios} persona${e.usuarios === 1 ? '' : 's'} tienen este perfil. Cámbialas de perfil antes de desactivarlo, o se quedarían sin acceso.`,
      );
    if (e.permisos.length === 0)
      return this.errorEdicion.set('Marca al menos un permiso; si no, quien tenga este perfil no podrá hacer nada.');

    this.guardando.set(true);
    try {
      const antes = new Set(this.perfiles().map((p) => p.idPerfil));
      let lista = await firstValueFrom(
        this.http.post<PerfilAdmin[]>('/api/configuracion/perfiles', {
          idPerfil: e.idPerfil,
          nombre,
          descripcion: e.descripcion.trim() || null,
          activo: e.activo,
        }),
      );
      const id = e.idPerfil ?? lista.find((p) => !antes.has(p.idPerfil))?.idPerfil;
      if (id) {
        lista = await firstValueFrom(
          this.http.put<PerfilAdmin[]>(`/api/configuracion/perfiles/${id}/permisos`, { permisos: e.permisos }),
        );
      }
      this.perfiles.set(lista);
      this.edicion.set(null);
      this.avisos.exito(
        e.idPerfil === null
          ? `Perfil "${nombre}" creado. Ya lo puedes elegir al dar de alta a alguien.`
          : `Perfil "${nombre}" actualizado.${e.usuarios ? ` Aplica a ${e.usuarios} persona${e.usuarios === 1 ? '' : 's'} la próxima vez que entren.` : ''}`,
      );
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar el perfil.'));
      await this.cargar();
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------------- Eliminar
  protected async eliminar(p: PerfilAdmin): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      this.perfiles.set(await firstValueFrom(this.http.delete<PerfilAdmin[]>(`/api/configuracion/perfiles/${p.idPerfil}`)));
      if (this.edicion()?.idPerfil === p.idPerfil) this.edicion.set(null);
      this.avisos.exito(`Perfil "${p.nombre}" eliminado.`);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo eliminar el perfil.'));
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
