import { OpcionMenu } from '../core/sesion/sesion.models';
import { agruparMenu, grupoDeRuta, guardarAbiertos, leerAbiertos } from './menu-grupos';
import { fusionarMenu, pestanasDeRuta, sinInicio } from './menu-grupos';

const op = (clave: string, ruta: string, grupo?: string): OpcionMenu => ({ clave, titulo: clave, icono: 'x', ruta, grupo });

const menu = [
  op('inicio', '/inicio'),
  op('gestion-nueva', '/gestion/nueva', 'Gestión'),
  op('herramienta', '/herramientas/ejemplo', 'Herramientas'),
  op('empleados', '/administracion/empleados', 'Administración'),
  op('campanas', '/administracion/campanas', 'Administración'),
];

describe('Menú con grupos que se abren y cierran', () => {
  it('agrupa en el orden del menú y deja Inicio suelto', () => {
    const s = agruparMenu(menu);
    expect(s.map((x) => [x.grupo, x.opciones.length])).toEqual([
      [null, 1],
      ['Gestión', 1],
      ['Herramientas', 1],
      ['Administración', 2],
    ]);
  });

  it('Gestión va suelta: no se repite como grupo y opción', () => {
    const [s] = agruparMenu([{ ...op('gestion-nueva', '/gestion/nueva', 'Gestión'), titulo: 'Gestión' }]);
    expect([s.grupo, s.opciones[0].grupo, s.opciones[0].ruta]).toEqual([null, undefined, '/gestion/nueva']);
  });

  it('quien tiene Gestión no ve Inicio; los demás sí', () => {
    expect(sinInicio(menu).map((o) => o.clave)).not.toContain('inicio');
    const sinGestion = menu.filter((o) => o.clave !== 'gestion-nueva');
    expect(sinInicio(sinGestion)).toEqual(sinGestion);
  });

  it('sabe en qué grupo está la pantalla actual', () => {
    expect(grupoDeRuta(menu, '/administracion/campanas?x=1')).toBe('Administración');
    expect(grupoDeRuta(menu, '/gestion/nueva')).toBe('Gestión');
    expect(grupoDeRuta(menu, '/inicio')).toBeNull();
    expect(grupoDeRuta(menu, '/otra')).toBeNull();
  });

  it('recuerda los grupos abiertos y aguanta datos dañados', () => {
    const datos: Record<string, string> = {};
    const almacen = { getItem: (k: string) => datos[k] ?? null, setItem: (k: string, v: string) => void (datos[k] = v) };

    expect(leerAbiertos(almacen)).toBeNull(); // primera vez
    guardarAbiertos(almacen, new Set(['Gestión', 'Administración']));
    expect([...leerAbiertos(almacen)!]).toEqual(['Gestión', 'Administración']);

    datos['unocontact.menuAbierto'] = '{no es json';
    expect(leerAbiertos(almacen)).toBeNull();
  });
});

describe('opciones juntas (Empleados, Carteras, Campañas)', () => {
  const op = (clave: string, ruta: string) => ({ clave, titulo: clave, icono: 'x', ruta, grupo: 'Administración' });
  const menu = [
    op('empleados', '/administracion/empleados'),
    op('alta-empleados', '/administracion/alta-empleados'),
    op('asignar-personal', '/administracion/asignar-personal'),
    op('bajas', '/administracion/bajas'),
    op('usuarios', '/administracion/usuarios'),
  ];

  it('junta Consulta, Alta y Bajas en "Empleados" en el lugar de la primera', () => {
    const r = fusionarMenu(menu);
    expect(r.map((o) => o.titulo)).toEqual(['Empleados', 'Carteras', 'usuarios']);
    expect(r[0].rutas).toEqual(['/administracion/empleados', '/administracion/alta-empleados', '/administracion/bajas']);
  });

  it('las pestañas son solo las que el perfil permite', () => {
    expect(pestanasDeRuta(menu, '/administracion/bajas')?.map((p) => p.titulo)).toEqual(['Consulta', 'Alta', 'Bajas']);
    // Con una sola pantalla de Carteras no hay pestañas.
    expect(pestanasDeRuta(menu, '/administracion/asignar-personal')).toBeNull();
    expect(pestanasDeRuta(menu, '/administracion/usuarios')).toBeNull();
  });
});

