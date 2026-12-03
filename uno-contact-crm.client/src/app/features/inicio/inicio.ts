import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';

/** Lo que se queda el saludo antes de abrir Gestión (la animación dura ~2.5 s). */
export const ESPERA_SALUDO_MS = 3500;

/** Saludo según la hora: días 05:00–11:59, tardes 12:00–18:59, noches el resto. */
export function saludoPorHora(hora: number): string {
  if (hora >= 5 && hora < 12) return 'Buenos días';
  if (hora >= 12 && hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Pantalla de inicio: logo de la empresa al centro y saludo según la hora. */
@Component({
  selector: 'app-inicio',
  template: `
    <section class="inicio" [class.animar]="animar">
      <img class="logo" src="brand/uno-logo-color.png" alt="UNO Contact Solutions Bureau" />
      <h1>{{ saludo() }}, {{ sesion.usuario() }}</h1>
      @if (sesion.sesion()?.cartera; as cartera) {
        <p class="campana">Campaña: <strong>{{ cartera }}</strong></p>
      }
      <!-- Solo al llegar después del login (igual que la animación): ni con F5 ni al regresar. -->
      @if (animar && !abreGestion) {
        <p class="ayuda">Elige un módulo en el menú de la izquierda.</p>
      }
    </section>
  `,
  styles: `
    /* Solo el logo al centro, sin tarjeta ni fondo. */
    .inicio {
      min-height: calc(100vh - 140px);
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
export class Inicio {
  protected readonly sesion = inject(SesionService);
  /** Solo después de un login exitoso (no con F5 ni al regresar desde otro módulo). */
  protected readonly animar = this.sesion.consumirAnimacionInicio();

  /** Quien tiene permiso de Gestión pasa solo a esa pantalla después del saludo (pedido del usuario, 03/12/2026). */
  protected readonly abreGestion = this.animar && this.sesion.tienePermiso('gestion-nueva');

  private readonly hora = signal(new Date().getHours());
  protected readonly saludo = computed(() => saludoPorHora(this.hora()));

  constructor() {
    // Si la pantalla se queda abierta, el saludo cambia solo (p. ej. de "días" a "tardes").
    const id = setInterval(() => this.hora.set(new Date().getHours()), 60_000);
    const router = inject(Router);
    const salto = this.abreGestion ? setTimeout(() => void router.navigateByUrl('/gestion/nueva'), ESPERA_SALUDO_MS) : undefined;
    inject(DestroyRef).onDestroy(() => {
      clearInterval(id);
      clearTimeout(salto); // si ya eligió otro módulo, no se le cambia la pantalla
    });
  }
}
