import { describe, expect, it } from 'vitest';
import { evaluarHorario } from './horario';

describe('evaluarHorario', () => {
  it('sin horas y sin marcar "Sin restricción" es error (no se guarda en blanco)', () => {
    const r = evaluarHorario('', '', false);
    expect(r.valido).toBe(false);
    expect(r.aplica).toBe(false);
  });

  it('sin horas con "Sin restricción" marcado es válido y no aplica', () => {
    expect(evaluarHorario('', '', true)).toMatchObject({ valido: true, aplica: false });
  });

  it('solo una hora (hora a medias, p. ej. sin a. m./p. m.) es error', () => {
    expect(evaluarHorario('08:00', '', false).valido).toBe(false);
  });

  it('horario completo aplica', () => {
    expect(evaluarHorario('08:00', '14:30', false)).toMatchObject({ valido: true, aplica: true });
  });
});
