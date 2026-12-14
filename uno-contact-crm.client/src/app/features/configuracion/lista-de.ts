import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ConfiguracionService, ListaCampana, TipoListaCampana } from '../../core/configuracion/configuracion.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';

/**
 * Qué lista usa la campaña en la que se está: la general (solo se mira) o la suya (se edita). La suya nace VACÍA y no
 * tiene que ver con la general (12/12/2026): se agrega lo que use. También puede volver a la general. No se elige otra campaña: para eso hay que cambiarse a ella.
 */
@Component({
  selector: 'app-lista-de',
  imports: [MatButtonModule, MatIconModule],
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
  protected readonly confirmarPropia = signal(false);
  /** Lista propia recién creada (o a la que le quitaron todo): se avisa que hay que agregar. */
  protected readonly vacia = computed(() => this.opciones().length === 0);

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

  protected async crear(c: ListaCampana): Promise<void> {
    await this.cambiar(() => this.servicio.crearLista(this.tipo(), c.idCartera), `${c.nombre} ya tiene su propia lista (vacía): agrega lo que use.`);
  }

  protected async volverAGeneral(c: ListaCampana): Promise<void> {
    await this.cambiar(() => this.servicio.quitarLista(this.tipo(), c.idCartera), `${c.nombre} volvió a la lista general.`);
  }

  private async cambiar(accion: () => Promise<ListaCampana>, exito: string): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      const c = await accion();
      this.avisos.exito(exito);
      this.poner(c);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
    } finally {
      this.confirmarGeneral.set(false);
      this.confirmarPropia.set(false);
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, porDefecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? porDefecto) : porDefecto;
  }
}

