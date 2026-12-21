import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecesoService } from '../herramientas/receso.service';
import { FinHorarioService, msParaSalida } from './fin-horario.service';
import { SesionService } from './sesion.service';

const MIN = 60_000;
const hm = (h: number, m: number) => h * 60 + m;

describe('msParaSalida (fin de horario, hora del servidor)', () => {
  it('turno de día: faltan minutos, y ya pasó', () => {
    expect(msParaSalida(hm(14, 25), '08:00', '14:30')).toBe(5 * MIN);
    expect(msParaSalida(hm(14, 30), '08:00', '14:30')).toBe(0);
    expect(msParaSalida(hm(14, 40), '08:00', '14:30')).toBe(-10 * MIN);
  });

  it('turno de noche que cruza la medianoche (22:00 a 06:00)', () => {
    expect(msParaSalida(hm(23, 0), '22:00', '06:00')).toBe(7 * 60 * MIN);
    expect(msParaSalida(hm(5, 55), '22:00', '06:00')).toBe(5 * MIN);
    expect(msParaSalida(hm(6, 10), '22:00', '06:00')).toBe(-10 * MIN);
  });

  it('muy pasado (más de los 15 min de espera): ya terminó', () => {
    expect(msParaSalida(hm(16, 0), '08:00', '14:30')).toBeLessThan(-15 * MIN);
  });
});

describe('FinHorarioService', () => {
  let http: HttpTestingController;
  let servicio: FinHorarioService;
  const ocupado = signal(false);
  const cerrarSesion = vi.fn().mockResolvedValue(undefined);
  const navegar = vi.fn().mockResolvedValue(true);

  /** El servidor dice que son las hh:mm. */
  async function arrancar(hhmm: string, horario = { aplica: true, entrada: '08:00', salida: '14:30' }) {
    const hoy = new Date();
    const [h, m] = hhmm.split(':').map(Number);
    const ahora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), h, m, 0);
    const promesa = servicio.iniciar();
    http.expectOne('/api/sesion/horario').flush({ ...horario, ahora: ahora.toISOString() });
    await promesa;
  }

  beforeEach(() => {
    ocupado.set(false);
    cerrarSesion.mockClear();
    navegar.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RecesoService, useValue: { ocupado } },
        { provide: SesionService, useValue: { cerrarSesion } },
        { provide: Router, useValue: { navigateByUrl: navegar } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(FinHorarioService);
  });

  afterEach(() => servicio.detener());

  it('lejos de la salida no avisa nada', async () => {
    await arrancar('10:00');
    expect(servicio.aviso()).toBe('');
    expect(cerrarSesion).not.toHaveBeenCalled();
  });

  it('5 minutos antes avisa que termine lo que está haciendo', async () => {
    await arrancar('14:26');
    expect(servicio.aviso()).toContain('Tu horario termina a las 2:30 p. m.');
    expect(cerrarSesion).not.toHaveBeenCalled();
  });

  it('a la hora, sin estar ocupado: cierra la sesión (FIN_HORARIO) y va al login con "expiró"', async () => {
    await arrancar('14:31');
    expect(cerrarSesion).toHaveBeenCalledWith('FIN_HORARIO', expect.stringContaining('14:30'));
    expect(navegar).toHaveBeenCalledWith('/acceso?expiro=1');
  });

  it('a la hora pero capturando: le espera; al guardar (ya no ocupado) cierra', async () => {
    ocupado.set(true);
    await arrancar('14:35');
    expect(servicio.aviso()).toContain('al guardar se cerrará tu sesión');
    expect(cerrarSesion).not.toHaveBeenCalled();
    ocupado.set(false);
    await servicio.tic();
    expect(cerrarSesion).toHaveBeenCalledWith('FIN_HORARIO', expect.any(String));
  });

  it('capturando pero ya pasaron los 15 minutos: cierra igual', async () => {
    ocupado.set(true);
    await arrancar('14:46');
    expect(cerrarSesion).toHaveBeenCalled();
  });

  it('sin restricción de horario nunca cierra', async () => {
    await arrancar('23:59', { aplica: false, entrada: '08:00', salida: '14:30' });
    expect(servicio.aviso()).toBe('');
    expect(cerrarSesion).not.toHaveBeenCalled();
  });
});
