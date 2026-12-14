import { EdicionPrograma, errorPrograma, textoCuando, textoHorario, textoPerfiles } from './recesos-programados-reglas';

describe('recesos programados: captura', () => {
  const hoy = '2026-12-02';
  const base: EdicionPrograma = {
    id: null, idCartera: 1, nombre: 'Comida', horaInicio: '14:00', horaFin: '15:00', modo: 'semana', fecha: hoy, dias: 31, activo: true,
    todos: false, perfiles: [1],
  };

  it('dice cuándo y a qué hora en palabras', () => {
    expect(textoCuando('2026-12-02', null)).toBe('Solo el 02/12/2026');
    expect(textoCuando(null, 31)).toBe('Lunes a viernes');
    expect(textoCuando(null, 127)).toBe('Todos los días');
    expect(textoCuando(null, 1 + 4 + 64)).toBe('Lun, Mié, Dom');
    expect(textoHorario('14:00', '15:00')).toBe('2:00 p. m. a 3:00 p. m.');
  });

  it('a quién: uno, varios o todos', () => {
    const perfiles = [{ idPerfil: 1, nombre: 'Gestor' }, { idPerfil: 2, nombre: 'Supervisor' }];
    expect(textoPerfiles(false, [1], perfiles)).toBe('Gestor');
    expect(textoPerfiles(false, [2, 1], perfiles)).toBe('Gestor, Supervisor');
    expect(textoPerfiles(true, [], perfiles)).toBe('Todos');
    expect(errorPrograma({ ...base, perfiles: [] }, hoy)).toContain('al menos un perfil');
    expect(errorPrograma({ ...base, perfiles: [], todos: true }, hoy)).toBe('');
  });

  it('acepta lo correcto', () => {
    expect(errorPrograma(base, hoy)).toBe('');
    expect(errorPrograma({ ...base, modo: 'fecha', dias: 0 }, hoy)).toBe('');
  });

  it('detiene lo que está mal', () => {
    expect(errorPrograma({ ...base, idCartera: 0 }, hoy)).toContain('campaña');
    // Su propio nombre (12/12/2026): obligatorio y de hasta 50 letras
    expect(errorPrograma({ ...base, nombre: '' }, hoy)).toBe('Escribe el nombre del receso.');
    expect(errorPrograma({ ...base, nombre: '   ' }, hoy)).toBe('Escribe el nombre del receso.');
    expect(errorPrograma({ ...base, nombre: 'x'.repeat(51) }, hoy)).toContain('hasta 50 letras');
    expect(errorPrograma({ ...base, nombre: 'Capacitación de calidad' }, hoy)).toBe('');
    expect(errorPrograma({ ...base, horaInicio: '' }, hoy)).toContain('a. m.');
    expect(errorPrograma({ ...base, horaFin: '03:00' }, hoy)).toContain('Revisa a. m. y p. m.');
    expect(errorPrograma({ ...base, horaFin: '14:05' }, hoy)).toContain('10 minutos');
    expect(errorPrograma({ ...base, dias: 0 }, hoy)).toContain('al menos un día');
    expect(errorPrograma({ ...base, modo: 'fecha', fecha: '2026-12-01' }, hoy)).toContain('ya pasó');
  });
});
