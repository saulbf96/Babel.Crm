import { ItemResultado, elegidos, errorLista, mover } from './resultados-reglas';

const item = (id: number, grupo: ItemResultado['grupo'], incluido = true): ItemResultado => ({
  id,
  nombre: `R${id}`,
  grupo,
  accion: 'COMENTARIO',
  calificacion: null,
  esPropio: false,
  incluido,
});

describe('resultados por campaña (#7)', () => {
  const lista = [item(2, 'TITULAR'), item(6, 'TITULAR', false), item(14, 'TITULAR'), item(13, 'TERCERO'), item(5, 'NO')];

  it('el orden se cuenta dentro de cada grupo y solo con los incluidos', () => {
    expect(elegidos(lista)).toEqual([
      { idTipoGestion: 2, orden: 1 },
      { idTipoGestion: 14, orden: 2 },
      { idTipoGestion: 13, orden: 1 },
      { idTipoGestion: 5, orden: 1 },
    ]);
  });

  it('mover sube y baja solo dentro del mismo grupo', () => {
    expect(mover(lista, 14, -1).map((x) => x.id)).toEqual([2, 14, 6, 13, 5]);
    expect(mover(lista, 2, -1).map((x) => x.id)).toEqual([2, 6, 14, 13, 5]); // ya es el primero
    expect(mover(lista, 14, 1).map((x) => x.id)).toEqual([2, 6, 14, 13, 5]); // no brinca a otro grupo
  });

  it('exige al menos un resultado en cada grupo', () => {
    expect(errorLista(lista)).toBeNull();
    expect(errorLista([item(2, 'TITULAR'), item(13, 'TERCERO', false), item(5, 'NO')])).toContain('"Sí, con otra persona"');
  });
});
