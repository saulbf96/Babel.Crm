import { ajustesPrevios } from './acceso-reglas';

const opciones = [
  { clave: 'gestion-nueva', titulo: 'Nueva Gestion' },
  { clave: 'gestion-agendar', titulo: 'Agendar Llamada' },
  { clave: 'bajas', titulo: 'Bajas de personal' },
];

describe('ajustes previos (permisos aparte del perfil)', () => {
  it('sin ajustes: no hay nada de más ni de menos', () => {
    expect(ajustesPrevios(['inicio', 'gestion-nueva'], ['inicio', 'gestion-nueva'], opciones)).toEqual({ extras: [], quitados: [] });
  });

  it('detecta lo que tiene de más y de menos, con su nombre', () => {
    const r = ajustesPrevios(['inicio', 'gestion-nueva', 'bajas'], ['inicio', 'gestion-nueva', 'gestion-agendar'], opciones);
    expect(r.extras).toEqual(['Bajas de personal']);
    expect(r.quitados).toEqual(['Agendar Llamada']);
  });
});
