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
import { GRUPOS, Grupo, ItemResultado, elegidos, mover } from '../campanas/resultados-reglas';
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

/**
 * Resultados de UNA campaña (#7) dentro de Configuración → Resultados de llamada: usa la lista general
 * o tiene la suya (palomear, ordenar, agregar propios) y las reglas de su promesa. Se guarda solo.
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
  protected readonly guardado = signal(false);
  protected readonly confirmarGeneral = signal(false);
  protected readonly propios = signal(false);
  protected readonly dias = signal(30);
  protected readonly tope = signal(false);
  protected readonly lista = signal<ItemResultado[]>([]);
  protected readonly calificaciones = signal<{ idCalificacion: number; nombre: string }[]>([]);
  protected readonly porGrupo = computed(() => {
    const l = this.propios() ? this.lista() : this.lista().filter((x) => x.incluido && !x.esPropio);
    const r = {} as Record<Grupo, ItemResultado[]>;
    for (const g of GRUPOS) r[g.clave] = l.filter((x) => x.grupo === g.clave);
    return r;
  });

  protected readonly nuevo: Record<Grupo, { nombre: string; accion: 'COMENTARIO' | 'PROMESA'; idCalificacion: number | null }> = {
    TITULAR: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
    TERCERO: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
    NO: { nombre: '', accion: 'COMENTARIO', idCalificacion: null },
  };

  private cola: Promise<unknown> = Promise.resolve();
  private temporizador?: ReturnType<typeof setTimeout>;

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
      const id = (n: string) => calificaciones.find((c) => c.nombre === n)?.idCalificacion ?? null;
      this.nuevo.TITULAR.idCalificacion = id('CONTACTO TITULAR');
      this.nuevo.TERCERO.idCalificacion = id('CONTACTO TERCERO');
      this.nuevo.NO.idCalificacion = id('NO CONTESTA');
      this.aplicar(config);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los resultados de la campaña.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private aplicar(c: ConfiguracionResultados): void {
    this.propios.set(c.resultadosPropios);
    this.dias.set(c.promesaDiasMaximo);
    this.tope.set(c.promesaTopeSaldo);
    this.lista.set(
      c.resultados.map((r) => ({
        id: r.idTipoGestion,
        nombre: r.nombre,
        grupo: r.contacto,
        accion: r.accion,
        calificacion: r.calificacion,
        esPropio: r.esPropio,
        incluido: r.incluido,
      })),
    );
  }

  // ---------------- General ↔ propia
  /** Crea la lista propia a partir de la general (todo marcado); luego se ajusta. */
  protected usarPropia(): void {
    this.propios.set(true);
    this.lista.update((l) => l.map((x) => ({ ...x, incluido: !x.esPropio || x.incluido })));
    this.guardar('Lista propia creada. Ahora quita, ordena o agrega lo que necesite esta campaña.');
  }

  protected usarGeneral(): void {
    this.confirmarGeneral.set(false);
    this.propios.set(false);
    this.guardar('La campaña volvió a la lista general.');
  }

  // ---------------- Lista propia
  protected marcar(item: ItemResultado, incluido: boolean, casilla?: { checked: boolean }): void {
    if (!incluido && !this.lista().some((x) => x.id !== item.id && x.grupo === item.grupo && x.incluido)) {
      this.avisos.aviso('Deja al menos un resultado en cada pregunta; si no, el gestor se quedaría sin opciones.');
      if (casilla) casilla.checked = true; // regresa la casilla a marcada
      return;
    }
    this.lista.update((l) => l.map((x) => (x.id === item.id ? { ...x, incluido } : x)));
    this.guardar();
  }

  protected mover(item: ItemResultado, direccion: -1 | 1): void {
    this.lista.update((l) => mover(l, item.id, direccion));
    this.guardar();
  }

  protected agregar(grupo: Grupo): void {
    const n = this.nuevo[grupo];
    const nombre = n.nombre.trim();
    if (!nombre) return this.avisos.aviso('Escribe el nombre del resultado.');
    if (this.lista().some((x) => x.nombre.trim().toUpperCase() === nombre.toUpperCase()))
      return this.avisos.aviso(`Ya existe "${nombre}". Márcalo en la lista en lugar de crearlo otra vez.`);
    this.encolar(async () => {
      try {
        const antes = new Set(this.lista().map((x) => x.id));
        const marcas = new Map(this.lista().map((x) => [x.id, x.incluido]));
        const orden = this.lista().map((x) => x.id);
        const config = await firstValueFrom(
          this.http.post<ConfiguracionResultados>(`${this.url}/propios`, {
            idTipoGestion: null,
            nombre,
            contacto: grupo,
            accion: n.accion,
            idCalificacion: n.idCalificacion,
          }),
        );
        // Conserva marcas/orden locales y mete el nuevo (incluido) al final de su pregunta.
        const servidor = config.resultados;
        const nuevo = servidor.find((r) => !antes.has(r.idTipoGestion));
        const lista: ItemResultado[] = orden
          .map((id) => servidor.find((r) => r.idTipoGestion === id))
          .filter((r): r is ResultadoDeCampana => !!r)
          .map((r) => ({ id: r.idTipoGestion, nombre: r.nombre, grupo: r.contacto, accion: r.accion, calificacion: r.calificacion, esPropio: r.esPropio, incluido: marcas.get(r.idTipoGestion) ?? r.incluido }));
        if (nuevo) {
          const ultimo = lista.map((x) => x.grupo).lastIndexOf(grupo);
          lista.splice(ultimo + 1, 0, { id: nuevo.idTipoGestion, nombre: nuevo.nombre, grupo, accion: nuevo.accion, calificacion: nuevo.calificacion, esPropio: true, incluido: true });
        }
        this.lista.set(lista);
        n.nombre = '';
        n.accion = 'COMENTARIO';
        await this.enviar();
        this.avisos.exito('Resultado agregado a esta campaña.');
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo agregar.'));
      }
    });
  }

  // ---------------- Reglas de la promesa
  protected cambiarDias(valor: number | null): void {
    const d = Number(valor);
    if (!Number.isInteger(d) || d < 1 || d > 90) {
      this.avisos.aviso('Los días máximos de la promesa deben ser de 1 a 90.');
      return void this.cargar();
    }
    this.dias.set(d);
    this.guardar();
  }

  protected cambiarTope(valor: boolean): void {
    this.tope.set(valor);
    this.guardar();
  }

  // ---------------- Guardado (en cola, uno tras otro)
  private guardar(exito?: string): void {
    this.encolar(async () => {
      try {
        await this.enviar();
        if (exito) this.avisos.exito(exito);
      } catch (e) {
        this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
        await this.cargar();
      }
    });
  }

  private async enviar(): Promise<void> {
    const config = await firstValueFrom(
      this.http.put<ConfiguracionResultados>(this.url, {
        resultadosPropios: this.propios(),
        promesaDiasMaximo: this.dias(),
        promesaTopeSaldo: this.tope(),
        resultados: this.propios() ? elegidos(this.lista()) : [],
      }),
    );
    if (!this.propios()) this.aplicar(config); // en general, mostrar la general tal cual
    this.guardado.set(true);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.guardado.set(false), 2000);
    this.cambio.emit();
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

  private mensaje(e: unknown, porDefecto: string): string {
    if (e instanceof HttpErrorResponse) {
      const cuerpo = e.error as { title?: string; detail?: string; mensaje?: string } | null;
      return cuerpo?.title ?? cuerpo?.detail ?? cuerpo?.mensaje ?? porDefecto;
    }
    return porDefecto;
  }
}
