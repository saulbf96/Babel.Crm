import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { InactividadService } from '../sesion/inactividad';
import { HerramientasService } from './herramientas.service';
import { RecesoProgramadoService, hora12 } from './receso-programado.service';
import { RecesoService } from './receso.service';

/**
 * Servidor de mentira con su propio reloj, 7 minutos adelantado a la computadora del gestor:
 * todo debe pasar a la hora del servidor. Comida de 14:00 a 15:00.
 */
describe('RecesoProgramadoService', () => {
  const DESFASE = 7 * 60_000;
  const dia = (h: number, m = 0, s = 0) => new Date(2026, 11, 2, h, m, s).getTime();
  const iso = (ms: number) => {
    const d = new Date(ms);
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  };
  const servidor = () => Date.now() + DESFASE;

  let programado: boolean;
  let receso: { id: number; nombre: string; inicio: string; fin: string } | null;
  let herramientas: Record<string, ReturnType<typeof vi.fn>>;
  let avisos: Record<string, ReturnType<typeof vi.fn>>;
  let s: RecesoProgramadoService;
  let r: RecesoService;

  const estado = () => {
    if (receso && servidor() >= dia(15)) receso = null;
    return {
      aplica: true,
      ahora: iso(servidor()),
      receso,
      programas: programado && !receso && servidor() < dia(15) ? [{ id: 5, nombre: 'Comida', inicio: iso(dia(14)), fin: iso(dia(15)) }] : [],
    };
  };

  async function entrarA(h: number, m = 0): Promise<void> {
    vi.setSystemTime(dia(h, m) - DESFASE);
    await s.iniciar();
  }
  const avanzar = (minutos: number) => vi.advanceTimersByTimeAsync(minutos * 60_000);

  beforeEach(() => {
    vi.useFakeTimers();
    programado = true;
    receso = null;
    herramientas = {
      recesoProgramado: vi.fn(async () => estado()),
      iniciarRecesoProgramado: vi.fn(async () => {
        programado = false;
        receso = { id: 90, nombre: 'Comida', inicio: iso(servidor()), fin: iso(dia(15)) };
        return estado();
      }),
      finalizarReceso: vi.fn(),
      tiposReceso: vi.fn().mockResolvedValue([]),
      recesos: vi.fn(async () => (receso ? [{ idReceso: 90, tipoReceso: 'Comida', inicio: receso.inicio, fin: null, minutos: null, minutosMaximo: 60 }] : [])),
    };
    avisos = { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: HerramientasService, useValue: herramientas },
        { provide: AvisosService, useValue: avisos },
        { provide: InactividadService, useValue: { mantenerViva: vi.fn() } },
      ],
    });
    s = TestBed.inject(RecesoProgramadoService);
    r = TestBed.inject(RecesoService);
  });

  afterEach(() => {
    s.detener();
    r.olvidar();
    vi.useRealTimers();
  });





  it('avisa 5 min antes, se activa a la hora del servidor, no deja regresar y a las 3 se quita solo', async () => {
    await entrarA(13, 50);
    expect(s.aviso()).toBe('');
    await avanzar(6);
    expect(s.aviso()).toBe('Comida a las 2:00 p. m.');
    expect(r.activo()).toBe(false);

    await avanzar(4.1);
    expect(r.actual()?.regreso).toBe('3:00 p. m.');
    expect(s.aviso()).toBe('');
    expect(await r.terminar()).toBe(false); // "Regresar" no existe; ni llamándolo
    expect(herramientas['finalizarReceso']).not.toHaveBeenCalled();

    await avanzar(55);
    expect(r.activo()).toBe(true);
    await avanzar(1.1 + 4);
    expect(r.activo()).toBe(false);
    expect(avisos['exito']).toHaveBeenCalledTimes(1);
    expect(herramientas['iniciarRecesoProgramado']).toHaveBeenCalledTimes(1);
  });

  it('en llamada: espera a que guarde', async () => {
    await entrarA(13, 58);
    r.ocupado.set(true);
    await avanzar(4);
    expect(r.activo()).toBe(false);
    expect(s.aviso()).toContain('termina y guarda');
    expect(s.aviso()).toContain('2:05 p. m.');
    r.ocupado.set(false);
    await vi.advanceTimersByTimeAsync(1100);
    expect(r.activo()).toBe(true);
  });

  it('en llamada: 5 minutos como máximo', async () => {
    await entrarA(13, 58);
    r.ocupado.set(true);
    await avanzar(6.9);
    expect(r.activo()).toBe(false);
    await avanzar(0.2);
    expect(r.activo()).toBe(true);
  });

  it('entra a las 2:20: le aparece de inmediato', async () => {
    await entrarA(14, 20);
    expect(r.activo()).toBe(true);
  });

  it('recarga en pleno receso: sigue bloqueado y sin botón de regresar', async () => {
    programado = false;
    receso = { id: 90, nombre: 'Comida', inicio: iso(dia(14)), fin: iso(dia(15)) };
    await entrarA(14, 30);
    await r.cargar();
    expect(r.actual()?.finMs).toBeTruthy();
    expect(r.restan()).toBe(30 * 60);
  });

  it('estaba en Break: pasa a Comida', async () => {
    herramientas['iniciarReceso'] = vi.fn().mockResolvedValue({ idReceso: 80, inicio: iso(dia(13, 58)), mensaje: '' });
    await entrarA(13, 58);
    await r.iniciar({ idTipoReceso: 1, nombre: 'Break', minutosMaximo: 15 });
    await avanzar(2.1);
    expect(r.actual()?.tipo).toBe('Comida');
  });

  it('el administrador lo termina antes: regresa en segundos', async () => {
    await entrarA(14, 0);
    expect(r.activo()).toBe(true);
    receso = null;
    await vi.advanceTimersByTimeAsync(16_000);
    expect(r.activo()).toBe(false);
    expect(avisos['aviso']).toHaveBeenCalledTimes(1);
  });

  it('sin conexión a la hora: insiste sin saturar y entra cuando regresa', async () => {
    await entrarA(13, 59);
    const bueno = herramientas['iniciarRecesoProgramado'].getMockImplementation()!;
    herramientas['iniciarRecesoProgramado'].mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await avanzar(2);
    const intentos = herramientas['iniciarRecesoProgramado'].mock.calls.length;
    expect(intentos).toBeGreaterThan(5);
    expect(intentos).toBeLessThan(16);
    herramientas['iniciarRecesoProgramado'].mockImplementation(bueno);
    await vi.advanceTimersByTimeAsync(6000);
    expect(r.activo()).toBe(true);
  });

  it('a quien nunca le aplica (ROOT) no se le pregunta más', async () => {
    herramientas['recesoProgramado'].mockResolvedValue({ aplica: false, ahora: '0001-01-01T00:00:00', receso: null, programas: [] });
    await entrarA(13, 59);
    await avanzar(10);
    expect(herramientas['recesoProgramado']).toHaveBeenCalledTimes(1);
    expect(r.activo()).toBe(false);
  });

  it('hora de 12 horas', () => {
    expect([hora12('00:05'), hora12('12:00'), hora12('14:05')]).toEqual(['12:05 a. m.', '12:00 p. m.', '2:05 p. m.']);
  });
});
