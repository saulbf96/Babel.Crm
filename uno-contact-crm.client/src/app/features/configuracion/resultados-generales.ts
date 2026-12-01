import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { GRUPOS, Grupo } from '../campanas/resultados-reglas';
import { nombreBonito } from '../gestion/gestion-reglas';
import { ResultadosCampana } from './resultados-campana';

interface ResultadoGeneral {
  idTipoGestion: number;
  nombre: string;
  contacto: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
  calificacion: string | null;
  activo: boolean;
  orden: number;
}

interface Calificacion {
  idCalificacion: number;
  nombre: string;
}

interface Edicion {
  id: number | null; // null = nuevo
  nombre: string;
  grupo: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
  activo: boolean;
}

/**
 * Configuración → Resultados de llamada (#7). Selector "Lista de": la GENERAL (la usan las campañas sin lista
 * propia) o una campaña. Patrón de Configuración: nada se guarda solo; Nuevo / Editar con Guardar, el orden
 * se cambia con ↑↓ y se confirma con "Guardar orden", avisos de creado / actualizado / orden guardado.
 */
@Component({
  selector: 'app-resultados-generales',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet, ResultadosCampana],
  templateUrl: './resultados-generales.html',
  styleUrl: './configuracion.css',
})
export class ResultadosGenerales implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);

  protected readonly grupos = GRUPOS;
  protected readonly nombreBonito = nombreBonito;
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly lista = signal<ResultadoGeneral[]>([]);
  protected readonly calificaciones = signal<Calificacion[]>([]);
  protected readonly edicion = signal<Edicion | null>(null);
  /** Orden cambiado con ↑↓ y aún sin guardar, por pregunta (ids en el orden nuevo). */
  protected readonly ordenPendiente = signal<Partial<Record<Grupo, number[]>>>({});

  /** 0 = lista general; si no, la campaña elegida. */
  protected readonly seleccion = signal(0);
  protected readonly listaCampanas = signal<{ idCartera: number; nombre: string; resultadosPropios: boolean }[]>([]);
  protected readonly campanaElegida = computed(() => this.listaCampanas().filter((c) => c.idCartera === this.seleccion()));
  protected readonly campanasConGeneral = computed(() => this.listaCampanas().filter((c) => !c.resultadosPropios).length);

  protected readonly porGrupo = computed(() => {
    const pend = this.ordenPendiente();
    const r = {} as Record<Grupo, ResultadoGeneral[]>;
    for (const g of GRUPOS) {
      const del = this.lista().filter((x) => x.contacto === g.clave);
      const orden = pend[g.clave];
      r[g.clave] = orden ? orden.map((id) => del.find((x) => x.idTipoGestion === id)!).filter(Boolean) : del;
    }
    return r;
  });

  ngOnInit(): void {
    void this.cargar();
    void this.cargarCampanas();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [lista, calificaciones] = await Promise.all([
        firstValueFrom(this.http.get<ResultadoGeneral[]>('/api/configuracion/resultados')),
        firstValueFrom(this.http.get<Calificacion[]>('/api/configuracion/calificaciones-telefono')),
      ]);
      this.lista.set(lista);
      this.calificaciones.set(calificaciones);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los resultados.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async cargarCampanas(): Promise<void> {
    try {
      this.listaCampanas.set(
        await firstValueFrom(this.http.get<{ idCartera: number; nombre: string; resultadosPropios: boolean }[]>('/api/configuracion/campanas')),
      );
    } catch {
      /* sin campañas solo se edita la general */
    }
  }

  protected cambiarSeleccion(id: number): void {
    if (this.edicion() || Object.keys(this.ordenPendiente()).length) {
      this.avisos.aviso('Guarda o cancela lo que estás editando antes de cambiar de lista.');
      return;
    }
    this.seleccion.set(id);
  }

  // ---------------- Nuevo / Editar
  protected nuevo(): void {
    this.edicion.set({ id: null, nombre: '', grupo: 'TITULAR', accion: 'COMENTARIO', idCalificacion: this.sugerida('TITULAR'), activo: true });
  }

  protected editar(r: ResultadoGeneral): void {
    this.edicion.set({
      id: r.idTipoGestion,
      nombre: nombreBonito(r.nombre),
      grupo: r.contacto,
      accion: r.accion,
      idCalificacion: r.idCalificacion,
      activo: r.activo,
    });
  }

  protected cancelar(): void {
    this.edicion.set(null);
  }

  /** Calificación sugerida según la pregunta (se puede cambiar). */
  protected sugerida(grupo: Grupo): number | null {
    const n = grupo === 'TITULAR' ? 'CONTACTO TITULAR' : grupo === 'TERCERO' ? 'CONTACTO TERCERO' : 'NO CONTESTA';
    return this.calificaciones().find((c) => c.nombre === n)?.idCalificacion ?? null;
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    const nombre = e.nombre.trim();
    if (!nombre) return this.avisos.aviso('Escribe el nombre del resultado.');
    if (this.lista().some((x) => x.idTipoGestion !== e.id && x.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.avisos.aviso(`Ya existe "${nombre}" en la lista general.`);
    if (!e.activo && !this.lista().some((x) => x.idTipoGestion !== e.id && x.contacto === e.grupo && x.activo))
      return this.avisos.aviso('Debe quedar al menos un resultado activo en cada pregunta.');

    this.guardando.set(true);
    try {
      this.lista.set(
        await firstValueFrom(
          this.http.post<ResultadoGeneral[]>('/api/configuracion/resultados', {
            idTipoGestion: e.id,
            nombre,
            contacto: e.grupo,
            accion: e.accion,
            idCalificacion: e.idCalificacion,
            activo: e.activo,
          }),
        ),
      );
      this.edicion.set(null);
      this.avisos.exito(e.id === null ? `Resultado "${nombre}" creado en la lista general.` : `Resultado "${nombre}" actualizado.`);
    } catch (err) {
      this.avisos.error(this.mensaje(err, 'No se pudo guardar el resultado.'));
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------------- Orden (↑↓ y luego "Guardar orden")
  protected mover(grupo: Grupo, id: number, direccion: -1 | 1): void {
    const ids = this.porGrupo()[grupo].map((x) => x.idTipoGestion);
    const i = ids.indexOf(id);
    const j = i + direccion;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.ordenPendiente.update((p) => ({ ...p, [grupo]: ids }));
  }

  protected cancelarOrden(grupo: Grupo): void {
    this.ordenPendiente.update((p) => {
      const c = { ...p };
      delete c[grupo];
      return c;
    });
  }

  protected async guardarOrden(grupo: Grupo): Promise<void> {
    const ids = this.ordenPendiente()[grupo];
    if (!ids || this.guardando()) return;
    this.guardando.set(true);
    try {
      this.lista.set(await firstValueFrom(this.http.put<ResultadoGeneral[]>('/api/configuracion/resultados/orden', { contacto: grupo, ids })));
      this.cancelarOrden(grupo);
      this.avisos.exito('Orden guardado. Así lo verán los gestores.');
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar el orden.'));
    } finally {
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
