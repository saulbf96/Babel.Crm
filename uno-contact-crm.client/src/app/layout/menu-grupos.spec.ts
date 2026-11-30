import { OpcionMenu } from '../core/sesion/sesion.models';
import { agruparMenu, grupoDeRuta, guardarAbiertos, leerAbiertos } from './menu-grupos';

const op = (clave: string, ruta: string, grupo?: string): OpcionMenu => ({ clave, titulo: clave, icono: 'x', ruta, grupo });

const menu = [
  op('inicio', '/inicio'),
  op('gestion-nueva', '/asesor', 'Gestión'),
  op('gestion-bloquear', '/gestion/bloquear', 'Gestión'),
  op('herramientas-buscar', '/herramientas/buscar', 'Herramientas'),
  op('empleados', '/administracion/empleados', 'Administración'),
  op('campanas', '/administracion/campanas', 'Administración'),
];

describe('Menú con grupos que se abren y cierran', () => {
  it('agrupa en el orden del menú y deja Inicio suelto', () => {
    const s = agruparMenu(menu);
    expect(s.map((x) => [x.grupo, x.opciones.length])).toEqual([
      [null, 1],
      ['Gestión', 2],
      ['Herramientas', 1],
      ['Administración', 2],
    ]);
  });

  it('sabe en qué grupo está la pantalla actual', () => {
    expect(grupoDeRuta(menu, '/administracion/campanas?x=1')).toBe('Administración');
    expect(grupoDeRuta(menu, '/gestion/bloquear')).toBe('Gestión');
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
