import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { EstadoRecesoProgramado } from './herramientas.models';
import { HerramientasService } from './herramientas.service';
import { RecesoService } from './receso.service';

const MINUTO = 60_000;
/** Con cuánto tiempo se avisa antes de que empiece. */
export const MINUTOS_AVISO = 5;
/** Lo más que se espera a quien está en llamada o capturando. */
export const MINUTOS_PARA_TERMINAR = 5;
/** Cada cuánto se pregunta al servidor: normal, y en receso (para regresar pronto si lo terminan antes). */
const MS_NORMAL = MINUTO;
const MS_EN_RECESO = 15_000;
const MS_REINTENTO = 5_000;

interface Programa {
  id: number;
  nombre: string;
  inicioMs: number;
  finMs: number;
}

/** "14:05" → "2:05 p. m." */
export function hora12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

/**
 * Receso programado por el administrador para los perfiles que elija de una campaña (02/12/2026). A la hora (la del SERVIDOR) se activa
 * solo y no deja regresar antes. Si el gestor está en llamada o capturando, se le esperan 5 minutos como máximo.
 */
@Injectable({ providedIn: 'root' })
export class RecesoProgramadoService {
  private readonly herramientas = inject(HerramientasService);
  private readonly receso = inject(RecesoService);
  private readonly avisos = inject(AvisosService);

  /** Franja discreta: "Comida a las 2:00 p. m." o "termina y guarda"; '' = nada. */
  readonly aviso = signal('');

  private programas: Programa[] = [];
  /** Desde cuándo sabe esta pantalla de cada programa (si lo crean ya empezado, también se dan los 5 minutos). */
  private readonly visto = new Map<string, number>();
  /** Hora del servidor menos la de esta computadora. */
  private desfase = 0;
  private proximaConsulta = 0;
  private trabajando = false;
  private reloj?: ReturnType<typeof setInterval>;
  /** Cambia al entrar o salir: una respuesta de la sesión anterior ya no aplica. */
  private turno = 0;

  async iniciar(): Promise<void> {
    this.detener();
    const turno = this.turno;
    const aplica = await this.consultar();
    if (turno !== this.turno || aplica === false) return;
    this.reloj = setInterval(() => void this.tic(), 1000);
    await this.tic();
  }

  detener(): void {
    this.turno++;
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = undefined;
    this.programas = [];
    this.visto.clear();
    this.aviso.set('');
    this.trabajando = false;
  }

  /** false = a este usuario no se le activan; null = no se pudo preguntar. */
  private async consultar(): Promise<boolean | null> {
    const turno = this.turno;
    try {
      const e = await this.herramientas.recesoProgramado();
      if (turno !== this.turno) return null;
      this.aplicar(e);
      return e.aplica;
    } catch {
      this.proximaConsulta = Date.now() + MS_REINTENTO;
      return null;
    }
  }

  private aplicar(e: EstadoRecesoProgramado): void {
    if (!e.aplica) return;
    const ahora = Date.now();
    this.desfase = Date.parse(e.ahora) - ahora;
    const ms = (iso: string) => Date.parse(iso) - this.desfase;

    this.programas = e.programas.map((p) => ({ id: p.id, nombre: p.nombre, inicioMs: ms(p.inicio), finMs: ms(p.fin) }));
    for (const p of e.programas) if (!this.visto.has(this.clave(p))) this.visto.set(this.clave(p), ahora);

    const actual = this.receso.actual();
    if (e.receso) {
      const r = e.receso;
      this.receso.ponerProgramado({
        id: r.id, tipo: r.nombre, inicioMs: ms(r.inicio), maximo: null, finMs: ms(r.fin), regreso: hora12(r.fin.slice(11, 16)),
      });
    } else if (actual?.finMs) {
      const aTiempo = ahora >= actual.finMs - 2000;
      this.receso.quitarProgramado();
      if (aTiempo) this.avisos.exito('¡Bienvenido de vuelta!');
      else this.avisos.aviso('Tu administrador terminó el receso. Ya puedes trabajar.');
    }
    this.proximaConsulta = ahora + (e.receso ? MS_EN_RECESO : MS_NORMAL);
  }

  private clave(p: { id: number; inicio?: string }): string {
    return `${p.id}|${p.inicio ?? ''}`;
  }

  private async tic(): Promise<void> {
    if (this.trabajando) return;
    this.trabajando = true;
    const turno = this.turno;
    try {
      await this.paso();
    } finally {
      if (turno === this.turno) this.trabajando = false;
    }
  }

  private async paso(): Promise<void> {
    const ahora = Date.now();
    const enReceso = this.receso.actual();
    if (enReceso?.finMs) {
      this.aviso.set('');
      // Al dar la hora se pregunta de inmediato (el servidor lo cierra); si falla, cada 5 s.
      if (ahora >= this.proximaConsulta || (ahora >= enReceso.finMs && ahora - enReceso.finMs < 1500)) await this.consultar();
      return;
    }

    const corriendo = this.programas.find((p) => p.inicioMs <= ahora && ahora < p.finMs);
    if (corriendo) {
      const limite = this.limite(corriendo);
      if (this.receso.ocupado() && ahora < limite) {
        this.aviso.set(`${corriendo.nombre}: termina y guarda. Empieza al guardar o, a más tardar, a las ${this.horaServidor(limite)}`);
      } else {
        this.aviso.set('');
        if (ahora >= this.reintentar) await this.empezar(corriendo);
        return;
      }
    } else {
      const sigue = this.programas.find((p) => p.inicioMs > ahora && p.inicioMs - ahora <= MINUTOS_AVISO * MINUTO);
      this.aviso.set(sigue ? `${sigue.nombre} a las ${this.horaServidor(sigue.inicioMs)}` : '');
    }
    if (ahora >= this.proximaConsulta) await this.consultar();
  }

  private reintentar = 0;

  private limite(p: Programa): number {
    const visto = [...this.visto].find(([clave]) => clave.startsWith(`${p.id}|`) && Math.abs(this.msDe(clave) - p.inicioMs) < 2000)?.[1];
    return Math.min(Math.max(p.inicioMs, visto ?? 0) + MINUTOS_PARA_TERMINAR * MINUTO, p.finMs);
  }

  private msDe(clave: string): number {
    return Date.parse(clave.split('|')[1]) - this.desfase;
  }

  private async empezar(p: Programa): Promise<void> {
    const turno = this.turno;
    try {
      const e = await this.herramientas.iniciarRecesoProgramado(p.id);
      if (turno === this.turno) this.aplicar(e);
    } catch (error) {
      if (turno !== this.turno) return;
      this.reintentar = Date.now() + MS_REINTENTO;
      // 400: ya no está corriendo (lo acaban de terminar o cambiar): se pregunta cómo quedó.
      if (error instanceof HttpErrorResponse && error.status === 400) await this.consultar();
    }
  }

  private horaServidor(ms: number): string {
    const d = new Date(ms + this.desfase);
    return hora12(`${d.getHours()}:${d.getMinutes()}`);
  }
}
