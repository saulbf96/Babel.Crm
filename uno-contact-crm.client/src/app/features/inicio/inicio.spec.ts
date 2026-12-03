import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SesionService } from '../../core/sesion/sesion.service';
import { ESPERA_SALUDO_MS, Inicio, saludoPorHora } from './inicio';

describe('saludoPorHora', () => {
  it('mañana, tarde y noche', () => {
    expect(saludoPorHora(5)).toBe('Buenos días');
    expect(saludoPorHora(11)).toBe('Buenos días');
    expect(saludoPorHora(12)).toBe('Buenas tardes');
    expect(saludoPorHora(18)).toBe('Buenas tardes');
    expect(saludoPorHora(19)).toBe('Buenas noches');
    expect(saludoPorHora(0)).toBe('Buenas noches');
    expect(saludoPorHora(4)).toBe('Buenas noches');
  });
});

describe('animación de Inicio', () => {
  it('solo una vez después del login', async () => {
    const { SesionService } = await import('../../core/sesion/sesion.service');
    const s = Object.create(SesionService.prototype) as InstanceType<typeof SesionService>;
    (s as unknown as { animarInicio: boolean }).animarInicio = false;
    expect(s.consumirAnimacionInicio()).toBe(false);          // F5 / sin login: no anima
    (s as unknown as { animarInicio: boolean }).animarInicio = true; // lo pone iniciarSesion()
    expect(s.consumirAnimacionInicio()).toBe(true);           // primera vez en Inicio
    expect(s.consumirAnimacionInicio()).toBe(false);          // regresar desde otro módulo
  });
});

describe('después del saludo', () => {
  const navigateByUrl = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    navigateByUrl.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  function abrir(recienEntro: boolean, conGestion: boolean) {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigateByUrl } },
        {
          provide: SesionService,
          useValue: {
            usuario: () => 'ANA',
            sesion: () => null,
            consumirAnimacionInicio: () => recienEntro,
            tienePermiso: (c: string) => conGestion && c === 'gestion-nueva',
          },
        },
      ],
    });
    return TestBed.createComponent(Inicio);
  }

  it('con permiso de Gestión abre esa pantalla', () => {
    abrir(true, true);
    vi.advanceTimersByTime(ESPERA_SALUDO_MS - 1);
    expect(navigateByUrl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/gestion/nueva');
  });

  it('sin permiso, o al regresar a Inicio, se queda', () => {
    abrir(true, false);
    vi.advanceTimersByTime(60_000);
    TestBed.resetTestingModule();
    abrir(false, true);
    vi.advanceTimersByTime(60_000);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('si eligió otro módulo antes, no se le cambia la pantalla', () => {
    abrir(true, true).destroy();
    vi.advanceTimersByTime(60_000);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });
});
