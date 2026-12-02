import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { SesionService } from '../sesion/sesion.service';
import { ResumenCarga } from './cargas.models';
import { CargasService } from './cargas.service';
import { CLAVE_CARGA, MS_CONSULTA, SeguimientoCargasService } from './seguimiento-cargas.service';

describe('SeguimientoCargasService', () => {
  const carga = (estatus: string, enProceso: string | null, mensaje: string | null = null) =>
    ({ idCarga: 7, idCartera: 14, cartera: 'LEGAL', estatus, enProceso, mensaje }) as ResumenCarga;

  let consultarCarga: ReturnType<typeof vi.fn>;
  let avisos: { exito: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  const autenticado = signal(true);

  /** Instancia nueva = la página se recargó. */
  function crear(): SeguimientoCargasService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: CargasService, useValue: { consultarCarga } },
        { provide: AvisosService, useValue: avisos },
        { provide: SesionService, useValue: { autenticado } },
      ],
    });
    return TestBed.inject(SeguimientoCargasService);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.removeItem(CLAVE_CARGA);
    autenticado.set(true);
    consultarCarga = vi.fn();
    avisos = { exito: vi.fn(), error: vi.fn() };
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem(CLAVE_CARGA);
  });





  it('en otra pantalla: sigue preguntando y avisa cuando el archivo está listo', async () => {
    const s = crear();
    consultarCarga.mockResolvedValueOnce(carga('LEYENDO', 'LEYENDO')).mockResolvedValue(carga('PREPARADA', null));
    s.seguir(carga('LEYENDO', 'LEYENDO'));
    await vi.advanceTimersByTimeAsync(MS_CONSULTA * 2);
    expect(s.actual()?.estatus).toBe('PREPARADA');
    expect(avisos.exito).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MS_CONSULTA * 5);
    expect(consultarCarga).toHaveBeenCalledTimes(2); // ya no sigue preguntando
  });





  it('al recargar la página retoma la carga que se estaba aplicando', async () => {
    crear().seguir(carga('PREPARADA', 'APLICANDO'));
    const s = crear();
    consultarCarga.mockResolvedValueOnce(carga('PREPARADA', 'APLICANDO')).mockResolvedValue(carga('APLICADA', null));
    await s.retomar();
    expect(s.actual()?.enProceso).toBe('APLICANDO');
    await vi.advanceTimersByTimeAsync(MS_CONSULTA);
    expect(avisos.exito).toHaveBeenCalledWith('Carga aplicada en LEGAL.');
    expect(localStorage.getItem(CLAVE_CARGA)).toBeNull();
  });

  it('si falla al aplicar dice por qué y la deja lista para confirmar otra vez', async () => {
    const s = crear();
    s.pantallaAbierta = true;
    consultarCarga.mockResolvedValue(carga('PREPARADA', null, 'No se aplicó la carga'));
    s.seguir(carga('PREPARADA', 'APLICANDO'));
    await vi.advanceTimersByTimeAsync(MS_CONSULTA);
    expect(avisos.error.mock.calls[0][0]).toBe('No se aplicó la carga');
    expect(s.actual()?.estatus).toBe('PREPARADA');
  });

  it('sin conexión sigue intentando; al cerrar sesión deja de preguntar pero la recuerda', async () => {
    const s = crear();
    consultarCarga.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    s.seguir(carga('PREPARADA', 'APLICANDO'));
    await vi.advanceTimersByTimeAsync(MS_CONSULTA * 3);
    expect(consultarCarga).toHaveBeenCalledTimes(3);
    autenticado.set(false);
    await vi.advanceTimersByTimeAsync(MS_CONSULTA * 3);
    expect(consultarCarga).toHaveBeenCalledTimes(3);
    expect(s.actual()).toBeNull();
    expect(localStorage.getItem(CLAVE_CARGA)).toBe('7');
  });

  it('si la carga recordada no es de este usuario, la olvida sin avisar', async () => {
    localStorage.setItem(CLAVE_CARGA, '7');
    consultarCarga.mockRejectedValue(new HttpErrorResponse({ status: 400 }));
    const s = crear();
    await s.retomar();
    expect(s.actual()).toBeNull();
    expect(localStorage.getItem(CLAVE_CARGA)).toBeNull();
    expect(avisos.error).not.toHaveBeenCalled();
  });
});
