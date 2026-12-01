import { HttpClient, HttpErrorResponse } from '@angular/common/http';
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
  campanasQueLaUsan: number;
}

interface Calificacion {
  idCalificacion: number;
  nombre: string;
}

/** Fila editable: lo que se ve en pantalla + lo guardado (para saber si cambió). */
interface Fila {
  id: number;
  nombre: string;
  grupo: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
  activo: boolean;
  guardado: ResultadoGeneral;
}

const aFila = (r: ResultadoGeneral): Fila => ({
  id: r.idTipoGestion,
  nombre: nombreBonito(r.nombre),
  grupo: r.contacto,
  accion: r.accion,
  idCalificacion: r.idCalificacion,
  activo: r.activo,
  guardado: r,
});

/**
 * Configuración → Resultados de llamada (#7): la lista GENERAL de "¿Qué pasó?", la que usan todas las
 * campañas sin lista propia. Igual que las otras pestañas: se guarda solo (casilla, listas, nombre al
 * salir del campo), ↑↓ para el orden y "Agregar" por pregunta. No se borran: se desactivan.
 */
@Component({
  selector: 'app-resultados-generales',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, ResultadosCampana],
  templateUrl: './resultados-generales.html',
  styleUrl: './configuracion.css',
})
export class ResultadosGenerales implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);

  protected readonly grupos = GRUPOS;
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly filas = signal<Fila[]>([]);
  protected readonly calificaciones = signal<Calificacion[]>([]);
  protected readonly campanas = signal(0);
  protected readonly guardadoReciente = signal<number | null>(null);
  /** 0 = lista general; si no, la campaña elegida. */
  protected readonly seleccion = signal(0);
  protected readonly listaCampanas = signal<{ idCartera: number; nombre: string; resultadosPropios: boolean }[]>([]);
  /** Arreglo de 0 o 1 elemento: al cambiar de campaña se vuelve a crear su panel. */
  protected readonly campanaElegida = computed(() => this.listaCampanas().filter((c) => c.idCartera === this.seleccion()));
  protected readonly porGrupo = computed(() => {
    const r = {} as Record<Grupo, Fila[]>;
    for (const g of GRUPOS) r[g.clave] = this.filas().filter((f) => f.grupo === g.clave);
    return r;
  });

  /** Agregar: lo que se captura en la última fila de cada pregunta. */
  protected readonly nuevo: Record<Grupo, { nombre: string; accion: 'COMENTARIO' | 'PROMESA'; idCalificacion: number | null }> = {
    TITULAR: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
    TERCERO: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
    NO: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
  };

  private cola: Promise<unknown> = Promise.resolve();
  private temporizador?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    void this.cargar();
    void this.cargarCampanas();
  }

  protected async cargarCampanas(): Promise<void> {
    try {
      const lista = await firstValueFrom(
        this.http.get<{ idCartera: number; nombre: string; resultadosPropios: boolean }[]>('/api/configuracion/campanas'),
      );
      this.listaCampanas.set(lista);
      this.campanas.set(lista.filter((c) => !c.resultadosPropios).length);
    } catch {
      /* sin lista de campañas solo se edita la general */
    }
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [lista, calificaciones] = await Promise.all([
        firstValueFrom(this.http.get<ResultadoGeneral[]>('/api/configuracion/resultados')),
        firstValueFrom(this.http.get<Calificacion[]>('/api/configuracion/calificaciones-telefono')),
      ]);
      this.calificaciones.set(calificaciones);
      this.aplicar(lista, null);
      // Calificación sugerida al agregar, según la pregunta.
      const id = (n: string) => calificaciones.find((c) => c.nombre === n)?.idCalificacion ?? null;
      this.nuevo.TITULAR.idCalificacion = id('CONTACTO TITULAR');
      this.nuevo.TERCERO.idCalificacion = id('CONTACTO TERCERO');
      this.nuevo.NO.idCalificacion = id('NO CONTESTA');
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los resultados.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected nombreBonito = nombreBonito;

  private cambiado(f: Fila): boolean {
    const g = f.guardado;
    return (
      f.nombre.trim().toUpperCase() !== g.nombre.toUpperCase() ||
      f.accion !== g.accion ||
      f.idCalificacion !== g.idCalificacion ||
      f.activo !== g.activo
    );
  }

  protected deshacer(f: Fila): void {
    this.filas.update((l) => l.map((x) => (x.id === f.id ? aFila(x.guardado) : x)));
  }

  /** Al salir del nombre, al cambiar una lista o la casilla: guarda esa fila. */
  protected guardarSiCambio(f: Fila): void {
    const id = f.id;
    this.encolar(async () => {
      const fila = this.filas().find((x) => x.id === id);
      if (!fila || !this.cambiado(fila)) return;
      if (!fila.nombre.trim()) {
        this.avisos.aviso('Escribe el nombre del resultado.');
        return this.deshacer(fila);
      }
      if (this.filas().some((x) => x.id !== id && x.nombre.trim().toUpperCase() === fila.nombre.trim().toUpperCase())) {
        this.avisos.aviso(`Ya existe "${fila.nombre.trim()}" en la lista.`);
        return this.deshacer(fila);
      }
      if (!fila.activo && !this.filas().some((x) => x.id !== id && x.grupo === fila.grupo && x.activo)) {
        this.avisos.aviso('Debe quedar al menos un resultado activo en cada pregunta.');
        return this.deshacer(fila);
      }
      try {
        const lista = await firstValueFrom(
          this.http.post<ResultadoGeneral[]>('/api/configuracion/resultados', {
            idTipoGestion: id,
            nombre: fila.nombre,
            contacto: fila.grupo,
            accion: fila.accion,
            idCalificacion: fila.idCalificacion,
            activo: fila.activo,
          }),
        );
        this.aplicar(lista, id);
        this.marcarGuardado(id);
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
        this.deshacer(fila);
      }
    });
  }

  protected mover(f: Fila, direccion: -1 | 1): void {
    const grupo = this.porGrupo()[f.grupo].map((x) => x.id);
    const i = grupo.indexOf(f.id);
    const j = i + direccion;
    if (i < 0 || j < 0 || j >= grupo.length) return;
    [grupo[i], grupo[j]] = [grupo[j], grupo[i]];
    this.encolar(async () => {
      try {
        const lista = await firstValueFrom(
          this.http.put<ResultadoGeneral[]>('/api/configuracion/resultados/orden', { contacto: f.grupo, ids: grupo }),
        );
        this.aplicar(lista, null);
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo cambiar el orden.'));
      }
    });
  }

  protected agregar(grupo: Grupo): void {
    const n = this.nuevo[grupo];
    const nombre = n.nombre.trim();
    if (!nombre) return this.avisos.aviso('Escribe el nombre del resultado.');
    if (this.filas().some((x) => x.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.avisos.aviso(`Ya existe "${nombre}" en la lista.`);
    this.encolar(async () => {
      try {
        const lista = await firstValueFrom(
          this.http.post<ResultadoGeneral[]>('/api/configuracion/resultados', {
            idTipoGestion: null,
            nombre,
            contacto: grupo,
            accion: n.accion,
            idCalificacion: n.idCalificacion,
            activo: true,
          }),
        );
        this.aplicar(lista, null);
        n.nombre = '';
        n.accion = 'COMENTARIO';
        this.avisos.exito('Resultado agregado.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo agregar.'));
      }
    });
  }

  /** La fila guardada toma lo del servidor; las demás conservan lo que se está editando. */
  private aplicar(lista: ResultadoGeneral[], idGuardado: number | null): void {
    const actuales = this.filas();
    this.filas.set(
      lista.map((r) => {
        const a = actuales.find((x) => x.id === r.idTipoGestion);
        return a && a.id !== idGuardado && this.cambiado(a) ? { ...a, guardado: r } : aFila(r);
      }),
    );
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
