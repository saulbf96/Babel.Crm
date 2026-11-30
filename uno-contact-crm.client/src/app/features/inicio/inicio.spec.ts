import { describe, expect, it } from 'vitest';
import { saludoPorHora } from './inicio';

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
