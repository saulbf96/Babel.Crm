import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ConfiguracionService } from '../../core/configuracion/configuracion.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';

/** Configuración → Sesión: minutos sin actividad para cerrar la sesión en la campaña en la que se está. Se guarda con botón. */
@Component({
  selector: 'app-sesion-config',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './sesion-config.html',
  styleUrl: './configuracion.css',
})
export class SesionConfig implements OnInit {
  private readonly servicio = inject(ConfiguracionService);
  private readonly avisos = inject(AvisosService);
  private readonly sesion = inject(SesionService);

  protected readonly opciones = [15, 30, 45, 60];
  private readonly idCartera = this.sesion.sesion()?.idCartera ?? 0;
  protected readonly nombre = this.sesion.cartera();
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly guardado = signal<number | null>(null);
  protected readonly minutos = signal<number | null>(null);

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      this.aplicar(await this.servicio.minutosSesion(this.idCartera));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar el tiempo de sesión.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private aplicar(minutos: number): void {
    this.guardado.set(minutos);
    this.minutos.set(minutos);
  }

  protected async guardar(): Promise<void> {
    const minutos = this.minutos();
    if (minutos === null || this.guardando()) return;
    this.guardando.set(true);
    try {
      this.aplicar(await this.servicio.guardarMinutosSesion(this.idCartera, minutos));
      await this.sesion.cargar(); // su reloj toma el tiempo nuevo
      this.avisos.exito('Tiempo de sesión guardado. A los demás les aplica al volver a entrar.');
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'));
    } finally {
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, porDefecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? porDefecto) : porDefecto;
  }
}
