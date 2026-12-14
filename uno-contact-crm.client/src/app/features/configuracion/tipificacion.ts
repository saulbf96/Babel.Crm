import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, firstValueFrom } from 'rxjs';
import { TipoGestion } from '../../core/gestion/gestion.models';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { Contacto, nivelesDe, nombreBonito } from '../gestion/gestion-reglas';
import { DatosOpcion, OpcionDialogo } from './opcion-dialogo';
import { conLoDeAdentro, filasDe, mover, poner, quePide, quitar } from './tipificacion-reglas';

interface ReglasArbol {
  propio: boolean;
  promesaDiasMaximo: number;
  promesaTopeSaldo: boolean;
  promesasActivasMaximo: number;
}

interface ConfiguracionArbol {
  /** null = es el general. */
  reglas: ReglasArbol | null;
  nodos: TipoGestion[];
}

/**
 * Configuración → Tipificación: el árbol que ve el gestor, con los niveles, promesas y preguntas que se necesiten.
 * Nada se guarda solo: los cambios quedan pendientes hasta "Guardar cambios".
 */
@Component({
  selector: 'app-tipificacion',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  templateUrl: './tipificacion.html',
  styleUrls: ['./configuracion.css', './tipificacion.css'],
})
export class Tipificacion implements OnInit {
  readonly idCartera = input.required<number>();
  readonly nombre = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  protected readonly puedeGeneral = inject(SesionService).tienePermiso('configuracion-tipificacion-general');

  protected readonly grupos: { clave: Contacto; titulo: string }[] = [
    { clave: 'si', titulo: 'Sí hubo contacto' },
    { clave: 'no', titulo: 'No hubo contacto' },
  ];
  protected readonly nombreBonito = nombreBonito;
  protected readonly quePide = quePide;
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly confirmar = signal<'propia' | 'general' | null>(null);
  private readonly calificaciones = signal<{ idCalificacion: number; nombre: string }[]>([]);

  /** Se está cambiando la lista general (la de todas las campañas sin lista propia). */
  protected readonly enGeneral = signal(false);
  private readonly guardado = signal<ConfiguracionArbol | null>(null);
  protected readonly tipos = signal<TipoGestion[]>([]);
  protected readonly reglas = signal<ReglasArbol | null>(null);
  protected readonly propio = computed(() => this.guardado()?.reglas?.propio ?? false);
  protected readonly editable = computed(() => !this.cargando() && (this.enGeneral() || this.propio()));

  private readonly cambioArbol = computed(() => JSON.stringify(this.tipos()) !== JSON.stringify(this.guardado()?.nodos ?? []));
  protected readonly hayCambios = computed(
    () => !!this.guardado() && (this.cambioArbol() || JSON.stringify(this.reglas()) !== JSON.stringify(this.guardado()!.reglas)),
  );

  private readonly abiertas = signal<ReadonlySet<number>>(new Set());
  protected readonly filas = computed(() => ({
    si: filasDe(this.tipos(), 'si', this.abiertas()),
    no: filasDe(this.tipos(), 'no', this.abiertas()),
  }));
  /** Opción que se va a quitar (pide confirmar). */
  protected readonly porQuitar = signal<number | null>(null);

  // ---------- Vista previa ----------
  protected readonly previa = signal(false);
  protected readonly contacto = signal<Contacto | null>(null);
  protected readonly camino = signal<number[]>([]);
  protected readonly niveles = computed(() => nivelesDe(this.contacto(), this.camino(), this.tipos()));
  protected readonly elegida = computed(() =>
    this.niveles().length > this.camino().length ? null : (this.tipos().find((t) => t.idTipoGestion === this.camino().at(-1)) ?? null),
  );

  private get url(): string {
    return this.enGeneral() ? '/api/configuracion/tipificacion-general' : `/api/configuracion/campanas/${this.idCartera()}/tipificacion`;
  }

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<boolean> {
    this.cargando.set(true);
    try {
      const [arbol, calificaciones] = await Promise.all([
        firstValueFrom(this.http.get<ConfiguracionArbol>(this.url)),
        firstValueFrom(this.http.get<{ idCalificacion: number; nombre: string }[]>('/api/configuracion/calificaciones-telefono')),
      ]);
      this.calificaciones.set(calificaciones);
      this.aplicar(arbol);
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la tipificación.'));
      return false;
    } finally {
      this.cargando.set(false);
    }
  }

  private aplicar(c: ConfiguracionArbol): void {
    this.guardado.set(c);
    this.tipos.set(c.nodos);
    this.reglas.set(c.reglas);
    this.porQuitar.set(null);
    this.camino.set([]);
  }

  // ---------- General ↔ propia ----------
  protected async crearPropia(): Promise<void> {
    this.confirmar.set(null);
    if (await this.enviar(this.http.post<ConfiguracionArbol>(`${this.url}/propia`, null)))
      this.avisos.exito(`${this.nombre()} ya tiene su propia lista (vacía): agrega sus opciones y guarda.`);
  }

  protected async volverAGeneral(): Promise<void> {
    this.confirmar.set(null);
    if (await this.enviar(this.http.delete<ConfiguracionArbol>(`${this.url}/propia`))) this.avisos.exito(`${this.nombre()} volvió a la lista general.`);
  }

  protected async verGeneral(si: boolean): Promise<void> {
    this.enGeneral.set(si);
    // Si no cargó, se queda donde estaba: no se debe guardar una lista en el lugar de la otra.
    if (!(await this.cargar())) this.enGeneral.set(!si);
  }

  // ---------- Árbol (cambios pendientes) ----------
  protected estaAbierta(id: number): boolean {
    return this.abiertas().has(id);
  }

  protected abrirCerrar(id: number): void {
    this.abiertas.update((a) => {
      const copia = new Set(a);
      if (!copia.delete(id)) copia.add(id);
      return copia;
    });
  }

  protected mover(t: TipoGestion, direccion: -1 | 1): void {
    this.cambiar(mover(this.tipos(), t, direccion));
  }

  protected cuantasQuita(t: TipoGestion): number {
    return conLoDeAdentro(t.idTipoGestion, this.tipos()).size - 1;
  }

  protected quitar(t: TipoGestion): void {
    this.cambiar(quitar(this.tipos(), t.idTipoGestion));
  }

  private cambiar(tipos: TipoGestion[]): void {
    this.tipos.set(tipos);
    this.porQuitar.set(null);
    this.camino.set([]);
  }

  /** @param padre null = en el primer nivel. */
  protected agregar(contacto: Contacto, padre: TipoGestion | null = null): void {
    this.abrirVentana(
      {
        // Negativo = todavía no se guarda.
        idTipoGestion: Math.min(0, ...this.tipos().map((t) => t.idTipoGestion)) - 1,
        idPadre: padre?.idTipoGestion ?? null,
        nombre: '',
        contacto: padre?.contacto ?? (contacto === 'si' ? 'TITULAR' : 'NO'),
        idCalificacion: padre?.idCalificacion ?? null,
        calificacion: null,
        accion: 'COMENTARIO',
        regla: null,
        campos: null,
      },
      true,
    );
  }

  protected editar(opcion: TipoGestion): void {
    this.abrirVentana(opcion, false);
  }

  private abrirVentana(opcion: TipoGestion, nueva: boolean): void {
    this.dialogo
      .open<OpcionDialogo, DatosOpcion, TipoGestion>(OpcionDialogo, {
        data: { opcion, nueva, tipos: this.tipos(), calificaciones: this.calificaciones() },
        width: '680px',
        maxWidth: '95vw',
        disableClose: true,
        autoFocus: 'input',
      })
      .afterClosed()
      .subscribe((o) => {
        if (!o) return;
        this.cambiar(poner(this.tipos(), o));
        const { idPadre } = o;
        if (idPadre != null) this.abiertas.update((a) => new Set(a).add(idPadre));
      });
  }

  protected cambiarReglas(datos: Partial<ReglasArbol>): void {
    this.reglas.update((r) => (r ? { ...r, ...datos } : r));
  }

  protected descartar(): void {
    const g = this.guardado();
    if (g) this.aplicar(g);
  }

  protected async guardar(): Promise<void> {
    const quedan = new Set(this.tipos().map((t) => t.idTipoGestion));
    const cuerpo = {
      nodos: this.cambioArbol() ? this.tipos() : null,
      quitados: this.guardado()!.nodos.map((t) => t.idTipoGestion).filter((id) => !quedan.has(id)),
      reglas: this.reglas(),
    };
    if (await this.enviar(this.http.put<ConfiguracionArbol>(this.url, cuerpo))) this.avisos.exito('Tipificación guardada.');
  }

  private async enviar(peticion: Observable<ConfiguracionArbol>): Promise<boolean> {
    if (this.guardando()) return false;
    this.guardando.set(true);
    try {
      this.aplicar(await firstValueFrom(peticion));
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
      return false;
    } finally {
      this.guardando.set(false);
    }
  }

  // ---------- Vista previa ----------
  protected probarContacto(c: Contacto): void {
    this.contacto.set(c);
    this.camino.set([]);
  }

  protected probar(nivel: number, t: TipoGestion): void {
    this.camino.update((c) => [...c.slice(0, nivel), t.idTipoGestion]);
  }

  private mensaje(e: unknown, porDefecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? porDefecto) : porDefecto;
  }
}
