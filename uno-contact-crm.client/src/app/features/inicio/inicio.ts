import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { SesionService } from '../../core/sesion/sesion.service';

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
    <section class="inicio">
      <img class="logo" src="brand/uno-logo-color.png" alt="UNO Contact Solutions Bureau" />
      <h1>{{ saludo() }}, {{ sesion.usuario() }}</h1>
      @if (sesion.sesion()?.cartera; as cartera) {
        <p class="campana">Campaña: <strong>{{ cartera }}</strong></p>
      }
      <p class="ayuda">Elige un módulo en el menú de la izquierda.</p>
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
  `,
})
export class Inicio {
  protected readonly sesion = inject(SesionService);

  private readonly hora = signal(new Date().getHours());
  protected readonly saludo = computed(() => saludoPorHora(this.hora()));

  constructor() {
    // Si la pantalla se queda abierta, el saludo cambia solo (p. ej. de "días" a "tardes").
    const id = setInterval(() => this.hora.set(new Date().getHours()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
