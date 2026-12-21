import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { RecesoService } from '../herramientas/receso.service';
import { hora12 } from '../herramientas/receso-programado.service';
import { ACCESO_SESION_EXPIRADA } from './perfil.guard';
import { SesionService } from './sesion.service';

/** Con cuánto tiempo se avisa antes de que termine su horario. */
export const MINUTOS_AVISO_HORARIO = 5;
/** Lo más que se espera a quien está en llamada o capturando (el servidor corta solo a los 15 min). */
export const MINUTOS_ESPERA_HORARIO = 15;
const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

interface HorarioSesion {
  aplica: boolean;
  entrada: string | null;
  salida: string | null;
  ahora: string;
}

/** Minutos de "HH:mm". */
const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Cuántos ms faltan para su hora de salida, contando desde su hora de entrada (sirve para turnos que cruzan la
 * medianoche). Negativo = ya pasó. `ahoraMin` en minutos del día (con fracción).
 */
export function msParaSalida(ahoraMin: number, entrada: string, salida: string): number {
  const desde = minutos(entrada) - 10;
  const largo = (((minutos(salida) - desde) % 1440) + 1440) % 1440;
  const pos = (((ahoraMin - desde) % 1440) + 1440) % 1440;
  // Fuera de la ventana (antes de entrar): se trata como que ya pasó la salida.
  return pos <= largo + MINUTOS_ESPERA_HORARIO ? (largo - pos) * MINUTO : -DIA;
}

/**
 * Fin de horario (10/12/2026, decisión del usuario). Con la hora del SERVIDOR:
 *  - 5 min antes: franja "Tu horario termina a las … termina lo que estás haciendo".
 *  - A la hora: si no está en llamada ni capturando, se cierra la sesión (FIN_HORARIO) y va al login con
 *    "Tu sesión expiró". Si está ocupado, se le espera: al guardar sale; a los 15 min el servidor la corta igual.
 */
@Injectable({ providedIn: 'root' })
export class FinHorarioService {
  private readonly http = inject(HttpClient);
  private readonly sesion = inject(SesionService);
  private readonly receso = inject(RecesoService);
  private readonly router = inject(Router);

  /** Franja de aviso; '' = nada. */
  readonly aviso = signal('');

  private horario: HorarioSesion | null = null;
  private desfase = 0;
  private reloj?: ReturnType<typeof setInterval>;
  private consulta?: ReturnType<typeof setInterval>;
  private cerrando = false;

  async iniciar(): Promise<void> {
    this.detener();
    await this.consultar();
    this.reloj = setInterval(() => void this.tic(), 5_000);
    // El admin le puede cambiar el horario a media sesión: se vuelve a preguntar cada 5 minutos.
    this.consulta = setInterval(() => void this.consultar(), 5 * MINUTO);
    await this.tic();
  }

  detener(): void {
    if (this.reloj) clearInterval(this.reloj);
    if (this.consulta) clearInterval(this.consulta);
    this.reloj = this.consulta = undefined;
    this.horario = null;
    this.aviso.set('');
    this.cerrando = false;
  }

  private async consultar(): Promise<void> {
    try {
      const h = await firstValueFrom(this.http.get<HorarioSesion>('/api/sesion/horario'));
      this.horario = h;
      this.desfase = Date.parse(h.ahora) - Date.now();
    } catch {
      // Sin respuesta: se queda con lo último (el servidor de todos modos corta a los 15 min).
    }
  }

  /** Lo llama el reloj; público para las pruebas. */
  async tic(): Promise<void> {
    const h = this.horario;
    if (!h?.aplica || !h.entrada || !h.salida || this.cerrando) {
      this.aviso.set('');
      return;
    }
    const servidor = new Date(Date.now() + this.desfase);
    const ahoraMin = servidor.getHours() * 60 + servidor.getMinutes() + servidor.getSeconds() / 60;
    const falta = msParaSalida(ahoraMin, h.entrada, h.salida);
    if (falta > MINUTOS_AVISO_HORARIO * MINUTO) {
      this.aviso.set('');
      return;
    }
    if (falta > 0) {
      this.aviso.set(`Tu horario termina a las ${hora12(h.salida)}: termina lo que estás haciendo.`);
      return;
    }
    if (this.receso.ocupado() && falta > -MINUTOS_ESPERA_HORARIO * MINUTO) {
      this.aviso.set('Tu horario terminó: termina y guarda; al guardar se cerrará tu sesión.');
      return;
    }
    this.cerrando = true;
    this.aviso.set('');
    await this.sesion.cerrarSesion('FIN_HORARIO', `Terminó su horario (${h.salida}).`).catch(() => undefined);
    await this.router.navigateByUrl(ACCESO_SESION_EXPIRADA);
  }
}
