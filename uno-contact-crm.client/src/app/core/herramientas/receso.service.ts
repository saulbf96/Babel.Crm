import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { InactividadService } from '../sesion/inactividad';
import { TipoReceso } from './herramientas.models';
import { HerramientasService } from './herramientas.service';

/** Minutos que se pasó de su receso (0 si va en tiempo). Como BABEL: "Se pasó de su break por X minutos". */
export function minutosExcedidos(segundos: number, minutosMaximo: number | null | undefined): number {
  if (!minutosMaximo || minutosMaximo <= 0) return 0;
  const exceso = segundos - minutosMaximo * 60;
  return exceso > 0 ? Math.ceil(exceso / 60) : 0;
}

export interface RecesoEnCurso {
  id: number;
  tipo: string;
  inicioMs: number;
  maximo: number | null;
  /** Solo en los programados por el administrador: a qué hora regresa (no puede antes) y cómo se muestra. */
  finMs?: number;
  regreso?: string;
}

/**
 * Receso del gestor (FRM_BLOQUEAR de BABEL). Vive a nivel de toda la app: mientras hay un receso
 * abierto la pantalla de receso cubre TODO (menú incluido) y solo deja regresar o cerrar sesión.
 * Si recarga o escribe otra dirección, al entrar se vuelve a mostrar.
 */
@Injectable({ providedIn: 'root' })
export class RecesoService {
  private readonly herramientas = inject(HerramientasService);
  private readonly inactividad = inject(InactividadService);
  private readonly avisos = inject(AvisosService);

  readonly tipos = signal<TipoReceso[]>([]);
  readonly actual = signal<RecesoEnCurso | null>(null);
  readonly segundos = signal(0);
  readonly terminando = signal(false);
  /** Receso elegido que espera confirmación (un clic por error no debe iniciarlo). */
  readonly porConfirmar = signal<TipoReceso | null>(null);
  readonly iniciando = signal(false);
  /** Está en llamada o capturando una gestión: el receso programado le espera unos minutos. */
  readonly ocupado = signal(false);
  /** Segundos que faltan para regresar (receso programado). */
  readonly restan = computed(() => {
    const r = this.actual();
    return r?.finMs ? Math.max(0, Math.round((r.finMs - r.inicioMs) / 1000) - this.segundos()) : 0;
  });
  readonly activo = computed(() => this.actual() !== null);
  readonly excedido = computed(() => minutosExcedidos(this.segundos(), this.actual()?.maximo));

  private reloj?: ReturnType<typeof setInterval>;

  /** Al entrar a la app: catálogo de tipos y, si quedó un receso abierto, lo retoma. */
  async cargar(): Promise<void> {
    try {
      const [tipos, recesos] = await Promise.all([this.herramientas.tiposReceso(), this.herramientas.recesos()]);
      this.tipos.set(tipos);
      if (this.actual()?.finMs) return; // receso programado: lo lleva RecesoProgramadoService
      const abierto = recesos.find((r) => !r.fin);
      if (abierto) this.poner(abierto.idReceso, abierto.tipoReceso ?? 'Receso', abierto.inicio, abierto.minutosMaximo);
      else this.limpiar(); // nada de otra sesión anterior en esta pestaña
    } catch {
      /* sin catálogo el botón Receso queda deshabilitado */
    }
  }

  /** Al cambiar de campaña: los recesos de la nueva. */
  async cargarTipos(): Promise<void> {
    try {
      this.tipos.set(await this.herramientas.tiposReceso());
    } catch {
      /* se quedan los que había */
    }
  }

  /** Paso 1: el gestor eligió un tipo; se le pide confirmar. */
  pedir(tipo: TipoReceso): void {
    this.porConfirmar.set(tipo);
  }

  cancelarPedido(): void {
    this.porConfirmar.set(null);
  }

  /** Paso 2: confirmó; ahora sí empieza a contar. */
  async confirmar(): Promise<void> {
    const tipo = this.porConfirmar();
    if (!tipo || this.iniciando()) return;
    this.iniciando.set(true);
    try {
      await this.iniciar(tipo);
    } finally {
      this.porConfirmar.set(null);
      this.iniciando.set(false);
    }
  }

  async iniciar(tipo: TipoReceso): Promise<void> {
    try {
      const activo = await this.herramientas.iniciarReceso(tipo.nombre);
      this.poner(activo.idReceso, tipo.nombre, activo.inicio, tipo.minutosMaximo);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo iniciar el receso.'));
    }
  }

  /**
   * Al cerrar sesión: el receso NO se termina (sigue abierto y contando en el servidor);
   * solo se olvida en esta pestaña para que otro usuario que entre no lo vea.
   */
  olvidar(): void {
    this.limpiar();
    this.porConfirmar.set(null);
    this.tipos.set([]);
  }

  /** Cierra el receso (solo con "Regresar a trabajar"). `silencioso` = sin aviso de bienvenida. */
  async terminar(silencioso = false): Promise<boolean> {
    const r = this.actual();
    if (!r || this.terminando()) return !r;
    if (r.finMs) return false; // programado: termina a su hora
    this.terminando.set(true);
    try {
      const excedido = this.excedido();
      await this.herramientas.finalizarReceso(r.id);
      this.limpiar();
      if (!silencioso) {
        if (excedido > 0) {
          this.avisos.aviso(`Te pasaste de tu ${r.tipo.toLowerCase()} por ${excedido} minuto${excedido === 1 ? '' : 's'}.`);
        } else {
          this.avisos.exito('¡Bienvenido de vuelta!');
        }
      }
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo terminar el receso.'));
      return false;
    } finally {
      this.terminando.set(false);
    }
  }

  /** Receso programado: cubre la pantalla aunque estuviera en otro receso. */
  ponerProgramado(r: RecesoEnCurso): void {
    this.porConfirmar.set(null);
    this.mostrar({ ...r, inicioMs: Math.min(r.inicioMs, Date.now()) });
  }

  quitarProgramado(): void {
    if (this.actual()?.finMs) this.limpiar();
  }

  private poner(id: number, tipo: string, inicio: string, maximo: number | null): void {
    const ms = Date.parse(inicio);
    const inicioMs = Number.isFinite(ms) ? Math.min(ms, Date.now()) : Date.now();
    this.mostrar({ id, tipo, inicioMs, maximo });
  }

  private mostrar(r: RecesoEnCurso): void {
    this.actual.set(r);
    this.tic();
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = setInterval(() => this.tic(), 1000);
  }

  private tic(): void {
    const r = this.actual();
    if (!r) return;
    this.segundos.set(Math.max(0, Math.floor((Date.now() - r.inicioMs) / 1000)));
    // Durante el receso la sesión no se cierra por inactividad (la comida dura más de 30 min).
    this.inactividad.mantenerViva();
  }

  private limpiar(): void {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = undefined;
    this.actual.set(null);
    this.segundos.set(0);
  }

  private mensaje(e: unknown, porDefecto: string): string {
    if (e instanceof HttpErrorResponse) {
      const cuerpo = e.error as { mensaje?: string; detail?: string; title?: string } | null;
      return cuerpo?.mensaje ?? cuerpo?.detail ?? cuerpo?.title ?? porDefecto;
    }
    return porDefecto;
  }
}
