import { TestBed } from '@angular/core/testing';
import { ConfiguracionService, ListaCampana } from '../../core/configuracion/configuracion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { ListaDe } from './lista-de';

describe('Configuración por campaña', () => {
  const legal = (propia: boolean): ListaCampana => ({ idCartera: 14, nombre: 'LEGAL', propia });
  const opciones = [
    { id: 1, nombre: 'Sucursal', activo: true },
    { id: 2, nombre: 'SPEI', activo: true },
    { id: 3, nombre: 'Vieja', activo: false },
  ];

  async function abrir(propia: boolean) {
    const servicio = {
      lista: vi.fn().mockResolvedValue(legal(propia)),
      crearLista: vi.fn().mockResolvedValue(legal(true)),
      quitarLista: vi.fn().mockResolvedValue(legal(false)),
    };
    const avisos = { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfiguracionService, useValue: servicio },
        { provide: SesionService, useValue: { sesion: () => ({ idCartera: 14, cartera: 'LEGAL' }) } },
        { provide: AvisosService, useValue: avisos },
      ],
    });
    const f = TestBed.createComponent(ListaDe);
    f.componentRef.setInput('tipo', 'LUGAR_PAGO');
    f.componentRef.setInput('opciones', opciones);
    const elegidas: ListaCampana[] = [];
    f.componentInstance.cambio.subscribe((l) => elegidas.push(l));
    const pantalla = f.nativeElement as HTMLElement;
    const listo = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    await listo();
    return {
      servicio,
      avisos,
      elegidas,
      pantalla,
      boton: async (texto: string) => {
        [...pantalla.querySelectorAll('button')].find((b) => b.textContent!.includes(texto))!.click();
        await listo();
      },
      casilla: async (i: number) => {
        pantalla.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[i].click();
        await listo();
      },
    };
  }

  it('abre la campaña en la que se está y no deja elegir otra', async () => {
    const p = await abrir(true);
    expect(p.servicio.lista).toHaveBeenCalledWith('LUGAR_PAGO', 14);
    expect(p.elegidas).toEqual([legal(true)]);
    expect(p.pantalla.querySelector('select')).toBeNull();
    expect(p.pantalla.textContent).toContain('Lista de LEGAL');
  });

  it('la campaña crea su lista solo con lo marcado; lo inactivo no se ofrece', async () => {
    const p = await abrir(false);
    expect(p.elegidas.at(-1)).toEqual({ idCartera: 14, nombre: 'LEGAL', propia: false });
    await p.boton('Crear lista propia');
    expect(p.pantalla.querySelectorAll('input[type=checkbox]').length).toBe(2);
    expect(p.servicio.crearLista).not.toHaveBeenCalled(); // nada se guarda solo
    await p.casilla(0);
    await p.boton('Guardar');
    expect(p.servicio.crearLista).toHaveBeenCalledWith('LUGAR_PAGO', 14, [2]);
    expect(p.elegidas.at(-1)?.propia).toBe(true);
    expect(p.pantalla.textContent).toContain('Lista de LEGAL');
  });

  it('sin nada marcado avisa y no guarda', async () => {
    const p = await abrir(false);
    await p.boton('Crear lista propia');
    await p.casilla(0);
    await p.casilla(1);
    await p.boton('Guardar');
    expect(p.avisos.aviso).toHaveBeenCalled();
    expect(p.servicio.crearLista).not.toHaveBeenCalled();
  });

  it('volver a la general pide confirmación', async () => {
    const p = await abrir(true);
    await p.boton('Volver a la lista general');
    expect(p.servicio.quitarLista).not.toHaveBeenCalled();
    await p.boton('Sí, volver');
    expect(p.servicio.quitarLista).toHaveBeenCalledWith('LUGAR_PAGO', 14);
    expect(p.elegidas.at(-1)?.propia).toBe(false);
  });
});
