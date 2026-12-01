import { nombrePuesto } from './puestos';

describe('puestos', () => {
  it('muestra el nombre en tipo oración (en la base va en mayúsculas)', () => {
    expect(nombrePuesto('EJECUTIVO TELEFONICO')).toBe('Ejecutivo telefonico');
    expect(nombrePuesto('  programador back ')).toBe('Programador back');
    expect(nombrePuesto('')).toBe('');
  });
});
