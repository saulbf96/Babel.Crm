import { errorAntesDeGuardar, fusionarFilas } from './configuracion-reglas';

interface Fila {
  id: number;
  nombre: string;
  guardado: { nombre: string };
}

const fila = (id: number, nombre: string, guardado = nombre): Fila => ({ id, nombre, guardado: { nombre: guardado } });
const cambiado = (f: Fila) => f.nombre !== f.guardado.nombre;

describe('fusionarFilas', () => {
  it('al guardar una fila, las otras editadas conservan lo que el usuario escribió', () => {
    const actuales = [fila(1, 'Break 2', 'Break'), fila(2, 'Comida X', 'Comida'), fila(3, 'Sanitario')];
    const servidor = [fila(1, 'Break 2'), fila(2, 'Comida'), fila(3, 'Sanitario')];

    const r = fusionarFilas(actuales, servidor, cambiado, 1);

    expect(r[0]).toEqual(fila(1, 'Break 2')); // la guardada queda como el servidor
    expect(r[1].nombre).toBe('Comida X'); // la otra sigue editada…
    expect(cambiado(r[1])).toBe(true); // …y sigue mostrando "Guardar"
    expect(r[2]).toEqual(fila(3, 'Sanitario'));
  });

  it('al eliminar, la fila desaparece y las editadas se conservan', () => {
    const actuales = [fila(1, 'A'), fila(2, 'B editada', 'B')];
    const servidor = [fila(2, 'B')];

    const r = fusionarFilas(actuales, servidor, cambiado, 1);

    expect(r.length).toBe(1);
    expect(r[0].nombre).toBe('B editada');
  });

  it('una fila nueva del servidor aparece tal cual', () => {
    const r = fusionarFilas([fila(1, 'A')], [fila(1, 'A'), fila(9, 'Junta')], cambiado, 9);
    expect(r.map((f) => f.nombre)).toEqual(['A', 'Junta']);
  });
});

describe('errorAntesDeGuardar', () => {
  const lista = [
    { id: 1, nombreGuardado: 'Break' },
    { id: 2, nombreGuardado: 'Comida' },
  ];

  it('no deja agregar un nombre repetido (sin importar mayúsculas, acentos o espacios)', () => {
    expect(errorAntesDeGuardar('Comida', null, lista, 'del receso', 30)).toContain('Ya existe');
    expect(errorAntesDeGuardar('  comída ', null, lista, 'del receso', 30)).toContain('Ya existe');
  });

  it('editar una fila con su mismo nombre sí se puede', () => {
    expect(errorAntesDeGuardar('Comida', 2, lista, 'del receso', 45)).toBeNull();
  });

  it('valida nombre vacío y minutos', () => {
    expect(errorAntesDeGuardar('  ', null, lista, 'del receso', 10)).toBe('Escribe el nombre del receso.');
    expect(errorAntesDeGuardar('Junta', null, lista, 'del receso', 0)).toContain('de 1 a 240');
    expect(errorAntesDeGuardar('Junta', null, lista, 'del receso', 241)).toContain('de 1 a 240');
    expect(errorAntesDeGuardar('Junta', null, lista, 'del receso', 20)).toBeNull();
  });

  it('las listas sin minutos no los validan', () => {
    expect(errorAntesDeGuardar('Pago en OXXO', null, lista, 'de la opción')).toBeNull();
  });
});

