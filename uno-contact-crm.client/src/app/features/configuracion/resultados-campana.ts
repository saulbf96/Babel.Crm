import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { GRUPOS, Grupo, ItemResultado, elegidos, errorLista, mover } from '../campanas/resultados-reglas';
import { nombreBonito } from '../gestion/gestion-reglas';

interface ResultadoDeCampana {
  idTipoGestion: number;
  nombre: string;
  contacto: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  calificacion: string | null;
  esPropio: boolean;
  incluido: boolean;
}

interface ConfiguracionResultados {
  resultadosPropios: boolean;
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  resultados: ResultadoDeCampana[];
}

interface NuevoPropio {
  nombre: string;
  grupo: Grupo;
  accion: 'COMENTARIO' | 'PROMESA';
  idCalificacion: number | null;
}

const aItems = (c: ConfiguracionResultados): ItemResultado[] =>
  c.resultados.map((r) => ({
    id: r.idTipoGestion,
    nombre: r.nombre,
    grupo: r.contacto,
    accion: r.accion,
    calificacion: r.calificacion,
    esPropio: r.esPropio,
    incluido: r.incluido,
  }));

/**
 * Resultados de UNA campaña (#7) en Configuración → Resultados de llamada. Nada se guarda solo:
 * - "Crear lista propia" / "Volver a la lista general": botones con confirmación y aviso.
 * - Lista propia (marcar, ordenar) y reglas de la promesa: los cambios quedan pendientes hasta "Guardar cambios".
 * - Agregar un resultado solo para esta campaña: panel con Guardar.
 */
@Component({
  selector: 'app-resultados-campana',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  templateUrl: './resultados-campana.html',
  styleUrl: './configuracion.css',
})
export class ResultadosCampana implements OnInit {
  readonly idCartera = input.required<number>();
  readonly nombre = input.required<string>();
  /** Avisa que cambió (para refrescar "lista propia / usa la general" en el selector). */
  readonly cambio = output<void>();

  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);

  protected readonly grupos = GRUPOS;
  protected readonly nombreBonito = nombreBonito;
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly confirmar = signal<'propia' | 'general' | null>(null);
  protected readonly calificaciones = signal<{ idCalificacion: number; nombre: string }[]>([]);

  /** Lo guardado (para saber si hay cambios y para descartar). */
  private readonly guardado = signal<ConfiguracionResultados | null>(null);
  protected readonly propios = computed(() => this.guardado()?.resultadosPropios ?? false);
  protected readonly lista = signal<ItemResultado[]>([]);
  protected readonly dias = signal(30);
  protected readonly tope = signal(false);
  protected readonly nuevo = signal<NuevoPropio | null>(null);

  protected readonly hayCambios = computed(() => {
    const g = this.guardado();
    if (!g) return false;
    if (this.dias() !== g.promesaDiasMaximo || this.tope() !== g.promesaTopeSaldo) return true;
    if (!g.resultadosPropios) return false;
    return JSON.stringify(elegidos(this.lista())) !== JSON.stringify(elegidos(aItems(g)));
  });

  protected readonly porGrupo = computed(() => {
    const l = this.propios() ? this.lista() : this.lista().filter((x) => x.incluido && !x.esPropio);
    const r = {} as Record<Grupo, ItemResultado[]>;
    for (const g of GRUPOS) r[g.clave] = l.filter((x) => x.grupo === g.clave);
    return r;
  });

  private get url(): string {
    return `/api/configuracion/campanas/${this.idCartera()}/resultados`;
  }

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [config, calificaciones] = await Promise.all([
        firstValueFrom(this.http.get<ConfiguracionResultados>(this.url)),
        firstValueFrom(this.http.get<{ idCalificacion: number; nombre: string }[]>('/api/configuracion/calificaciones-telefono')),
      ]);
      this.calificaciones.set(calificaciones);
      this.aplicar(config);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los resultados de la campaña.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private aplicar(c: ConfiguracionResultados): void {
    this.guardado.set(c);
    this.lista.set(aItems(c));
    this.dias.set(c.promesaDiasMaximo);
    this.tope.set(c.promesaTopeSaldo);
  }

  // ---------------- General ↔ propia (botones con confirmación)
  protected async crearPropia(): Promise<void> {
    this.confirmar.set(null);
    // La lista propia empieza como copia de la general (todo marcado); luego se ajusta y se guarda.
    const copia = this.lista().map((x) => ({ ...x, incluido: !x.esPropio || x.incluido }));
    if (await this.enviar(true, copia)) this.avisos.exito(`${this.nombre()} ya tiene su propia lista (copia de la general). Ajústala y da Guardar cambios.`);
  }

  protected async volverAGeneral(): Promise<void> {
    this.confirmar.set(null);
    if (await this.enviar(false, [])) this.avisos.exito(`${this.nombre()} volvió a la lista general.`);
  }

  // ---------------- Cambios pendientes
  protected marcar(item: ItemResultado, incluido: boolean): void {
    this.lista.update((l) => l.map((x) => (x.id === item.id ? { ...x, incluido } : x)));
  }

  protected mover(item: ItemResultado, direccion: -1 | 1): void {
    this.lista.update((l) => mover(l, item.id, direccion));
  }

  protected descartar(): void {
    const g = this.guardado();
    if (g) this.aplicar(g);
  }

  protected async guardarCambios(): Promise<void> {
    const d = Number(this.dias());
    if (!Number.isInteger(d) || d < 1 || d > 90) return this.avisos.aviso('Los días máximos de la promesa deben ser de 1 a 90.');
    if (this.propios()) {
      const error = errorLista(this.lista());
      if (error) return this.avisos.aviso(error);
    }
    if (await this.enviar(this.propios(), this.lista())) this.avisos.exito(`Cambios de ${this.nombre()} guardados.`);
  }

  // ---------------- Agregar resultado solo para esta campaña (panel con Guardar)
  protected abrirNuevo(grupo: Grupo): void {
    const n = grupo === 'TITULAR' ? 'CONTACTO TITULAR' : grupo === 'TERCERO' ? 'CONTACTO TERCERO' : 'NO CONTESTA';
    this.nuevo.set({ nombre: '', grupo, accion: 'COMENTARIO', idCalificacion: this.calificaciones().find((c) => c.nombre === n)?.idCalificacion ?? null });
  }

  protected async guardarNuevo(): Promise<void> {
    const n = this.nuevo();
    if (!n || this.guardando()) return;
    if (this.hayCambios()) return this.avisos.aviso('Primero guarda o descarta los cambios pendientes.');
    const nombre = n.nombre.trim();
    if (!nombre) return this.avisos.aviso('Escribe el nombre del resultado.');
    if (this.lista().some((x) => x.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.avisos.aviso(`Ya existe "${nombre}". Márcalo en la lista en lugar de crearlo otra vez.`);
    this.guardando.set(true);
    try {
      const antes = new Set(this.lista().map((x) => x.id));
      const config = await firstValueFrom(
        this.http.post<ConfiguracionResultados>(`${this.url}/propios`, {
          idTipoGestion: null,
          nombre,
          contacto: n.grupo,
          accion: n.accion,
          idCalificacion: n.idCalificacion,
        }),
      );
      // El nuevo entra marcado al final de su pregunta y se guarda la lista.
      const items = aItems(config).map((x) => (antes.has(x.id) ? { ...x, incluido: this.lista().find((y) => y.id === x.id)?.incluido ?? x.incluido } : { ...x, incluido: true }));
      this.guardando.set(false);
      if (await this.enviar(true, items)) {
        this.nuevo.set(null);
        this.avisos.exito(`Resultado "${nombre}" agregado solo para ${this.nombre()}.`);
      }
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo agregar el resultado.'));
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------------- Envío
  private async enviar(propios: boolean, lista: ItemResultado[]): Promise<boolean> {
    if (this.guardando()) return false;
    this.guardando.set(true);
    try {
      const config = await firstValueFrom(
        this.http.put<ConfiguracionResultados>(this.url, {
          resultadosPropios: propios,
          promesaDiasMaximo: Number(this.dias()),
          promesaTopeSaldo: this.tope(),
          resultados: propios ? elegidos(lista) : [],
        }),
      );
      // Conserva el orden elegido en pantalla (el servidor ya lo guardó así).
      const orden = lista.map((x) => x.id);
      const items = aItems(config).sort((a, b) => {
        const ia = orden.indexOf(a.id);
        const ib = orden.indexOf(b.id);
        return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      });
      this.guardado.set({ ...config, resultados: config.resultados });
      this.lista.set(propios ? items : aItems(config));
      this.dias.set(config.promesaDiasMaximo);
      this.tope.set(config.promesaTopeSaldo);
      // Para que "hay cambios" compare contra lo que se ve (mismo orden).
      this.guardado.set({ ...config, resultados: this.lista().map((x) => ({ idTipoGestion: x.id, nombre: x.nombre, contacto: x.grupo, accion: x.accion, calificacion: x.calificacion, esPropio: x.esPropio, incluido: x.incluido })) });
      this.cambio.emit();
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
      return false;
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
