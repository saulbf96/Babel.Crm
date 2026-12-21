import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { EN_SEGUNDO_PLANO } from '../core/http/segundo-plano';
import { rutaApi } from '../core/http/ruta-api';

export const COLORES_NOTA = ['amarillo', 'verde', 'azul', 'rosa', 'morado', 'gris'] as const;
export const LARGO_NOTA = 2000;

/** La nota del usuario, como la dejó. */
export interface DatosNota {
  texto: string;
  color: (typeof COLORES_NOTA)[number];
  estado: 'abierta' | 'minimizada' | 'cerrada';
  /** null = donde sale siempre (abajo a la derecha). */
  x: number | null;
  y: number | null;
  /** Transparente y los clics la atraviesan, para usar lo que tapa. */
  fantasma: boolean;
}

const API = '/api/nota-rapida';
const ESPERA_MS = 500;
const REINTENTO_MS = 5000;
const SALIR_MS = 3000;

/**
 * Nota rápida guardada con el usuario (en el servidor): al volver a entrar está igual y nadie más la ve.
 * Vive y muere con el marco (providers de NotaRapida): al cerrar sesión no queda nada en el navegador.
 */
@Injectable()
export class NotaRapidaService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly context = new HttpContext().set(EN_SEGUNDO_PLANO, true);

  /** null = todavía no se lee. Mientras tanto no se puede escribir: taparía lo que tenía guardado. */
  readonly nota = signal<DatosNota | null>(null);
  readonly sinConexion = signal(false);

  private pendiente = false;
  private version = 0;
  private reloj?: ReturnType<typeof setTimeout>;
  private envio?: Promise<void>;
  private cerrado = false;

  /** Lee la nota; con algo por guardar no, para no pisar lo escrito. */
  async cargar(): Promise<boolean> {
    if (this.pendiente || this.envio) return true;
    const version = this.version;
    try {
      const nota = await firstValueFrom(this.http.get<DatosNota>(API, { context: this.context }));
      if (version === this.version && !this.cerrado) this.nota.set(nota);
    } catch {
      // Se queda la que ya se veía (si había).
    }
    return this.nota() !== null;
  }

  cambiar(cambio: Partial<DatosNota>): void {
    const nota = this.nota();
    if (!nota) return;
    this.version++;
    this.nota.set({ ...nota, ...cambio });
    this.pendiente = true;
    this.programar(ESPERA_MS);
  }

  /** Antes de cerrar sesión: espera a que se guarde, sin detener la salida si no hay conexión. */
  async guardarAlSalir(): Promise<void> {
    await Promise.race([this.guardar(), new Promise((r) => setTimeout(r, SALIR_MS))]);
  }

  /** Se cierra o refresca la página: lo pendiente se manda sin esperar respuesta. */
  guardarAlCerrar(): void {
    if (!this.pendiente) return;
    void fetch(rutaApi(API), {
      method: 'PUT',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-UnoContact-Crm': '1' },
      body: JSON.stringify(this.nota()),
    }).catch(() => undefined);
  }

  ngOnDestroy(): void {
    this.cerrado = true;
    clearTimeout(this.reloj);
  }

  async guardar(): Promise<void> {
    clearTimeout(this.reloj);
    while (this.envio) await this.envio;
    if (!this.pendiente) return;
    this.envio = this.enviar().finally(() => (this.envio = undefined));
    await this.envio;
  }

  private programar(ms: number): void {
    clearTimeout(this.reloj);
    if (!this.cerrado) this.reloj = setTimeout(() => void this.guardar(), ms);
  }

  private async enviar(): Promise<void> {
    this.pendiente = false;
    try {
      await firstValueFrom(this.http.put(API, this.nota(), { context: this.context }));
      this.sinConexion.set(false);
    } catch (e) {
      // 401: terminó la sesión; 403: le quitaron el permiso. Reintentar no sirve.
      if (e instanceof HttpErrorResponse && (e.status === 401 || e.status === 403)) return;
      this.pendiente = true;
      this.sinConexion.set(true);
      this.programar(REINTENTO_MS);
    }
  }
}
