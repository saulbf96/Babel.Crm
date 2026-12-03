import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { ConfiguracionService, ListaCampana, TipoListaCampana } from '../../core/configuracion/configuracion.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';

/**
 * Qué lista usa la campaña en la que se está: la general (solo se mira) o la suya (se edita). Puede crear la suya
 * marcando lo que usa, o volver a la general. No se elige otra campaña: para eso hay que cambiarse a ella.
 */
@Component({
  selector: 'app-lista-de',
  imports: [MatButtonModule, MatCheckboxModule, MatIconModule],
  templateUrl: './lista-de.html',
  styleUrl: './configuracion.css',
})
export class ListaDe implements OnInit {
  readonly tipo = input.required<TipoListaCampana>();
  /** Lo que se ve en la tabla (sin lista propia, es la general). */
  readonly opciones = input.required<readonly { id: number; nombre: string; activo: boolean }[]>();
  /** Se está editando algo o cargando. */
  readonly bloqueado = input(false);
  /** Al abrir y cada vez que cambia de lista. */
  readonly cambio = output<ListaCampana>();

  private readonly servicio = inject(ConfiguracionService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  protected readonly campana = signal<ListaCampana | null>(null);
  protected readonly guardando = signal(false);
  protected readonly confirmarGeneral = signal(false);
  /** Ids marcados mientras se crea la lista propia; null = panel cerrado. */
  protected readonly marcados = signal<ReadonlySet<number> | null>(null);
  protected readonly activas = computed(() => this.opciones().filter((o) => o.activo));

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    const s = this.sesion.sesion();
    const idCartera = s?.idCartera ?? 0;
    try {
      this.poner(await this.servicio.lista(this.tipo(), idCartera));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la lista de la campaña.'));
      this.cambio.emit({ idCartera, nombre: s?.cartera ?? '', propia: false }); // sin saber, solo se mira
    }
  }

  private poner(c: ListaCampana): void {
    this.campana.set(c);
    this.cambio.emit(c);
  }

  protected abrirCrear(): void {
    this.marcados.set(new Set(this.activas().map((o) => o.id)));
  }

  protected marcar(id: number, si: boolean): void {
    const s = new Set(this.marcados());
    if (si) s.add(id);
    else s.delete(id);
    this.marcados.set(s);
  }

  protected async crear(c: ListaCampana): Promise<void> {
    const ids = [...(this.marcados() ?? [])];
    if (!ids.length) return this.avisos.aviso('Marca al menos una opción.');
    await this.cambiar(() => this.servicio.crearLista(this.tipo(), c.idCartera, ids), `${c.nombre} ya tiene su propia lista.`);
  }

  protected async volverAGeneral(c: ListaCampana): Promise<void> {
    await this.cambiar(() => this.servicio.quitarLista(this.tipo(), c.idCartera), `${c.nombre} volvió a la lista general.`);
  }

  private async cambiar(accion: () => Promise<ListaCampana>, exito: string): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      const c = await accion();
      this.marcados.set(null);
      this.avisos.exito(exito);
      this.poner(c);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
    } finally {
      this.confirmarGeneral.set(false);
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, porDefecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? porDefecto) : porDefecto;
  }
}
