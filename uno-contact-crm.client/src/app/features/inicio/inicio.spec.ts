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
