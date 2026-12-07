import { validarArchivo } from './validar-archivo';

const archivo = (nombre: string, bytes: number) => new File([new Uint8Array(bytes)], nombre);

describe('Validar archivo antes de subir', () => {
  it('acepta xlsx, csv y txt', () => {
    expect(validarArchivo(archivo('LEGAL.xlsx', 10), 60)).toBeNull();
    expect(validarArchivo(archivo('cartera.CSV', 10), 60)).toBeNull();
    expect(validarArchivo(archivo('cartera.txt', 10), 60)).toBeNull();
  });

  it('rechaza otros tipos, vacíos y pesados con mensaje claro', () => {
    expect(validarArchivo(archivo('viejo.xls', 10), 60)).toContain('Excel 97-2003');
    expect(validarArchivo(archivo('foto.png', 10), 60)).toContain('Sube un archivo .xlsx o .csv');
    expect(validarArchivo(archivo('vacio.xlsx', 0), 60)).toBe('El archivo está vacío.');
    expect(validarArchivo(archivo('grande.xlsx', 2 * 1024 * 1024), 1)).toContain('el máximo es 1 MB');
  });
});
