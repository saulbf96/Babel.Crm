import { TestBed } from '@angular/core/testing';
import { ConfiguracionService } from '../../core/configuracion/configuracion.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { SesionConfig } from './sesion-config';

describe('Configuración → Sesión', () => {
  it('guarda los minutos de su campaña y su reloj los toma en ese momento', async () => {
    const servicio = { minutosSesion: vi.fn().mockResolvedValue(30), guardarMinutosSesion: vi.fn().mockResolvedValue(15) };
    const sesion = { sesion: () => ({ idCartera: 14 }), cartera: () => 'LEGAL', cargar: vi.fn().mockResolvedValue(undefined) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfiguracionService, useValue: servicio },
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: { exito: vi.fn(), error: vi.fn() } },
      ],
    });
    const f = TestBed.createComponent(SesionConfig);
    const listo = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    await listo();
    const pantalla = f.nativeElement as HTMLElement;
    const lista = pantalla.querySelector('select')!;
    lista.selectedIndex = 0; // 15 minutos
    lista.dispatchEvent(new Event('change'));
    await listo();
    expect(servicio.guardarMinutosSesion).not.toHaveBeenCalled(); // nada se guarda solo
    [...pantalla.querySelectorAll('button')].find((b) => b.textContent!.includes('Guardar cambios'))!.click();
    await listo();
    expect(servicio.guardarMinutosSesion).toHaveBeenCalledWith(14, 15);
    expect(sesion.cargar).toHaveBeenCalled();
  });
});
