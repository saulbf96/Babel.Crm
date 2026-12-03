import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { SesionService } from '../../core/sesion/sesion.service';

/** Saludo según la hora: días 05:00–11:59, tardes 12:00–18:59, noches el resto. */
export function saludoPorHora(hora: number): string {
  if (hora >= 5 && hora < 12) return 'Buenos días';
  if (hora >= 12 && hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/**
 * Logo, saludo según la hora y campaña, con animación al iniciar sesión (una sola vez).
 * Se ve en Inicio y, para quien tiene ese permiso, en Gestión mientras no haya cuenta abierta.
 */
@Component({
  selector: 'app-bienvenida',
  template: `
    <section class="bienvenida" [class.animar]="animar">
      <img class="logo" src="brand/uno-logo-color.png" alt="UNO Contact Solutions Bureau" />
      <h1>{{ saludo() }}, {{ sesion.usuario() }}</h1>
      @if (sesion.sesion()?.cartera; as cartera) {
        <p class="campana">Campaña: <strong>{{ cartera }}</strong></p>
      }
      <p class="ayuda">{{ ayuda() }}</p>
    </section>
  `,
  styles: `
    /* Solo el logo al centro, sin tarjeta ni fondo. */
    .bienvenida {
      min-height: calc(100vh - var(--alto-ocupado, 140px));
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 32px 16px;
    }

    .logo {
      width: 320px;
      max-width: 80%;
      height: auto;
      user-select: none;
    }

    h1 {
      margin: 28px 0 6px;
      font-size: 1.6rem;
      font-weight: 700;
      color: #012169;
    }

    .campana {
      margin: 2px 0;
      color: #4a5568;
    }

    .campana strong {
      color: #003087;
    }

    .ayuda {
      margin: 2px 0;
      font-size: 0.9rem;
      color: #767676;
    }

    /* Entrada después del login (total ~2.5 s, el usuario la pidió más lenta): el logo aparece con fade + escala suave
       y luego los textos suben uno tras otro. */
    .animar .logo {
      animation: logo-entra 1200ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
    }

    .animar h1,
    .animar .campana,
    .animar .ayuda {
      animation: texto-sube 800ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
    }

    .animar h1 { animation-delay: 900ms; }
    .animar .campana { animation-delay: 1300ms; }
    .animar .ayuda { animation-delay: 1700ms; }

    @keyframes logo-entra {
      from { opacity: 0; transform: scale(0.92); }
      to { opacity: 1; transform: scale(1); }
    }

    @keyframes texto-sube {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }

    /* Quien pidió "reducir movimiento" en su equipo no ve la animación. */
    @media (prefers-reduced-motion: reduce) {
      .animar .logo,
      .animar h1,
      .animar .campana,
      .animar .ayuda {
        animation: none;
      }
    }
  `,
})
export class Bienvenida {
  readonly ayuda = input.required<string>();
  protected readonly sesion = inject(SesionService);
  /** Solo después de un login exitoso (no con F5 ni al regresar desde otro módulo). */
  protected readonly animar = this.sesion.consumirAnimacionInicio();

  private readonly hora = signal(new Date().getHours());
  protected readonly saludo = computed(() => saludoPorHora(this.hora()));

  constructor() {
    // Si la pantalla se queda abierta, el saludo cambia solo (p. ej. de "días" a "tardes").
    const id = setInterval(() => this.hora.set(new Date().getHours()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
