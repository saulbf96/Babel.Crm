import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InactividadService, MINUTOS_INACTIVIDAD } from '../core/sesion/inactividad';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { SesionService } from '../core/sesion/sesion.service';

/** Estructura principal: barra superior y menú lateral según los perfiles del usuario. */
@Component({
  selector: 'app-shell',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatListModule,
    MatSidenavModule,
    MatToolbarModule,
    MatTooltipModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class Shell {
  protected readonly sesion = inject(SesionService);
  private readonly router = inject(Router);

  /** Reloj de inactividad: corre de 30:00 hacia abajo y se reinicia con cualquier actividad. */
  protected readonly inactividad = inject(InactividadService);
  protected readonly minutosInactividad = MINUTOS_INACTIVIDAD;

  /** Hora actual (reloj normal), se refresca cada segundo. */
  private readonly ahora = signal(new Date());
  private static readonly FORMATO_HORA = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: true });
  private static readonly FORMATO_FECHA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  protected readonly horaActual = () => Shell.FORMATO_HORA.format(this.ahora());
  protected readonly fechaHoy = () => Shell.FORMATO_FECHA.format(this.ahora());

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.inactividad.iniciar(destroyRef);
    const id = setInterval(() => this.ahora.set(new Date()), 1000);
    destroyRef.onDestroy(() => clearInterval(id));
  }

  protected readonly esMovil = toSignal(
    inject(BreakpointObserver).observe(Breakpoints.Handset).pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected async salir(): Promise<void> {
    this.inactividad.detener();
    await this.sesion.cerrarSesion();
    await this.router.navigateByUrl('/acceso');
  }
}
