import { TestBed } from '@angular/core/testing';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { InactividadService } from '../sesion/inactividad';
import { HerramientasService } from './herramientas.service';
import { RecesoService, minutosExcedidos } from './receso.service';

describe('receso', () => {
  it('calcula cuántos minutos se pasó del receso', () => {
    expect(minutosExcedidos(14 * 60, 15)).toBe(0);
    expect(minutosExcedidos(15 * 60, 15)).toBe(0);
    expect(minutosExcedidos(15 * 60 + 1, 15)).toBe(1);
    expect(minutosExcedidos(18 * 60, 15)).toBe(3);
    expect(minutosExcedidos(999, null)).toBe(0);
  });
});

describe('RecesoService', () => {
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  let herramientas: Record<string, ReturnType<typeof vi.fn>>;
  let avisos: { exito: ReturnType<typeof vi.fn>; aviso: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let inactividad: { mantenerViva: ReturnType<typeof vi.fn> };

  function crear(): RecesoService {
    TestBed.configureTestingModule({
      providers: [
        { provide: HerramientasService, useValue: herramientas },
        { provide: AvisosService, useValue: avisos },
        { provide: InactividadService, useValue: inactividad },
      ],
    });
    return TestBed.inject(RecesoService);
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    herramientas = {
      tiposReceso: vi.fn().mockResolvedValue([{ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 }]),
      recesos: vi.fn().mockResolvedValue([]),
      iniciarReceso: vi.fn().mockResolvedValue({ idReceso: 7, inicio: new Date().toISOString(), mensaje: '' }),
      finalizarReceso: vi.fn().mockResolvedValue({ id: 7, mensaje: '' }),
    };
    avisos = { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() };
    inactividad = { mantenerViva: vi.fn() };
  });

  it('al entrar retoma el receso que quedó abierto (recargó la página)', async () => {
    herramientas['recesos'].mockResolvedValue([
      { idReceso: 3, tipoReceso: 'Comida', inicio: hace(10), fin: null, minutos: null, minutosMaximo: 60 },
      { idReceso: 2, tipoReceso: 'Break', inicio: hace(200), fin: hace(190), minutos: 10, minutosMaximo: 15 },
    ]);
    const s = crear();
    await s.cargar();

    expect(s.activo()).toBe(true);
    expect(s.actual()?.id).toBe(3);
    expect(s.segundos()).toBeGreaterThanOrEqual(600);
    expect(inactividad.mantenerViva).toHaveBeenCalled(); // la sesión no se cierra en receso
    await s.terminar(true);
  });

  it('sin receso abierto no muestra la pantalla de receso', async () => {
    const s = crear();
    await s.cargar();
    expect(s.activo()).toBe(false);
    expect(s.tipos().length).toBe(1);
  });

  it('elegir un receso NO lo inicia hasta confirmar (clic por error)', async () => {
    const s = crear();
    const tipo = { idTipoReceso: 2, nombre: 'Comida', minutosMaximo: 60 };

    s.pedir(tipo);
    expect(s.porConfirmar()).toEqual(tipo);
    expect(s.activo()).toBe(false);
    expect(herramientas['iniciarReceso']).not.toHaveBeenCalled();

    s.cancelarPedido(); // "Cancelar": no pasó nada
    expect(s.porConfirmar()).toBeNull();
    expect(herramientas['iniciarReceso']).not.toHaveBeenCalled();

    s.pedir(tipo);
    await s.confirmar(); // "Sí, iniciar receso"
    expect(herramientas['iniciarReceso']).toHaveBeenCalledWith('Comida');
    expect(s.activo()).toBe(true);
    expect(s.porConfirmar()).toBeNull();
    await s.terminar(true);
  });

  it('si regresa a tiempo da la bienvenida', async () => {
    const s = crear();
    await s.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });
    expect(s.activo()).toBe(true);

    expect(await s.terminar()).toBe(true);
    expect(s.activo()).toBe(false);
    expect(herramientas['finalizarReceso']).toHaveBeenCalledWith(7);
    expect(avisos.exito).toHaveBeenCalled();
  });

  it('si se pasó del tiempo le avisa por cuántos minutos', async () => {
    herramientas['iniciarReceso'].mockResolvedValue({ idReceso: 8, inicio: hace(18), mensaje: '' });
    const s = crear();
    await s.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });

    expect(s.excedido()).toBe(3);
    await s.terminar();
    expect(avisos.aviso).toHaveBeenCalledWith('Te pasaste de tu break por 3 minutos.');
  });

  it('al cerrar sesión el receso NO se termina en el servidor; al volver a entrar sigue con su tiempo', async () => {
    herramientas['iniciarReceso'].mockResolvedValue({ idReceso: 9, inicio: hace(5), mensaje: '' });
    const s = crear();
    await s.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });

    s.olvidar(); // cerrar sesión
    expect(s.activo()).toBe(false);
    expect(herramientas['finalizarReceso']).not.toHaveBeenCalled();

    // vuelve a entrar 40 minutos después de haber iniciado: el servidor todavía lo tiene abierto
    herramientas['recesos'].mockResolvedValue([
      { idReceso: 9, tipoReceso: 'Break', inicio: hace(40), fin: null, minutos: null, minutosMaximo: 15 },
    ]);
    await s.cargar();
    expect(s.actual()?.id).toBe(9);
    expect(s.segundos()).toBeGreaterThanOrEqual(40 * 60); // cuenta todo el tiempo fuera
    expect(s.excedido()).toBe(25);
    await s.terminar(true);
  });

  it('si otro usuario entra en la misma pestaña no ve el receso anterior', async () => {
    const s = crear();
    await s.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });
    herramientas['recesos'].mockResolvedValue([]);
    await s.cargar();
    expect(s.activo()).toBe(false);
  });

  it('si el servidor falla al terminar, sigue en receso y avisa el error', async () => {
    herramientas['finalizarReceso'].mockRejectedValue(new Error('sin red'));
    const s = crear();
    await s.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });

    expect(await s.terminar()).toBe(false);
    expect(s.activo()).toBe(true);
    expect(avisos.error).toHaveBeenCalled();
    herramientas['finalizarReceso'].mockResolvedValue({ id: 7, mensaje: '' });
    await s.terminar(true);
  });
});
