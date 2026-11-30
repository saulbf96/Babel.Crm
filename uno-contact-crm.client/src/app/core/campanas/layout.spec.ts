import { AnalisisArchivo, ColumnaAnalizada } from './campanas.models';
import { aCampos, combinar, desdeAnalisis, desdeCampos, validarLayout } from './layout';

const col = (columna: string, extra: Partial<ColumnaAnalizada> = {}): ColumnaAnalizada => ({
  orden: 0,
  columna,
  tipoSugerido: 'TEXTO',
  destinoSugerido: 'ADICIONAL',
  porcentajeVacios: 0,
  longitudMaxima: 5,
  valoresUnicos: false,
  ejemplos: [],
  ...extra,
});

const archivo = (...columnas: ColumnaAnalizada[]): AnalisisArchivo => ({ nombreArchivo: 'x.xlsx', filas: 10, columnas });

describe('Layout de campaña', () => {
  it('desde un archivo toma lo que propuso el análisis', () => {
    const filas = desdeAnalisis(archivo(col('CLIENTE_UNICO', { destinoSugerido: 'LLAVE' }), col('VACIA', { destinoSugerido: 'IGNORAR', porcentajeVacios: 100 })));

    expect(filas.map((f) => [f.orden, f.columna, f.destino, f.obligatorio])).toEqual([
      [1, 'CLIENTE_UNICO', 'LLAVE', true],
      [2, 'VACIA', 'IGNORAR', false],
    ]);
    expect(validarLayout(filas)).toEqual([]);
    // Ninguna llega marcada para el gestor: cada campaña elige qué ve.
    expect(filas.every((f) => !f.visibleGestor)).toBe(true);
  });

  it('al editar con archivo conserva lo configurado, agrega las nuevas y marca las que no vienen', () => {
    const actual = desdeCampos([
      { orden: 1, columna: 'CUENTA', etiqueta: 'Cuenta', tipoDato: 'TEXTO', destino: 'LLAVE', obligatorio: true, visibleGestor: true },
      { orden: 2, columna: 'PRODUCTO', etiqueta: 'Producto', tipoDato: 'TEXTO', destino: 'ADICIONAL', obligatorio: false, visibleGestor: true },
    ]);

    const filas = combinar(actual, archivo(col('cuenta'), col('ZONA'), col('ID_CLIENTE', { destinoSugerido: 'LLAVE' })));

    expect(filas.map((f) => [f.columna, f.destino, f.estado])).toEqual([
      ['CUENTA', 'LLAVE', null], // misma columna aunque cambie mayúsculas
      ['PRODUCTO', 'ADICIONAL', 'no-viene'],
      ['ZONA', 'ADICIONAL', 'nueva'],
      ['ID_CLIENTE', 'ADICIONAL', 'nueva'], // ya hay número de cuenta: no se duplica
    ]);
  });

  it('valida lo mismo que el servidor', () => {
    const filas = aCampos(
      desdeCampos([
        { orden: 1, columna: 'A', etiqueta: '', tipoDato: 'FECHA', destino: 'LLAVE', obligatorio: false, visibleGestor: true },
        { orden: 2, columna: 'a', etiqueta: '', tipoDato: 'TEXTO', destino: 'SALDO', obligatorio: false, visibleGestor: true },
        { orden: 3, columna: 'TEL', etiqueta: '', tipoDato: 'ENTERO', destino: 'TELEFONO', obligatorio: false, visibleGestor: true },
      ]),
    );

    expect(filas[0].obligatorio).toBe(true);
    expect(filas[0].etiqueta).toBe('A');
    expect(validarLayout(filas)).toEqual([
      'Columnas repetidas: A.',
      'El número de cuenta debe ser texto o entero.',
      'El saldo debe ser decimal o entero.',
      'Las columnas de teléfono deben ser tipo Teléfono: TEL.',
    ]);
  });
});
