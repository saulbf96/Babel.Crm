import { TestBed } from '@angular/core/testing';
import { SesionService } from '../../core/sesion/sesion.service';
import { Bienvenida, saludoPorHora } from './bienvenida';

describe('saludoPorHora', () => {
  it('mañana, tarde y noche', () => {
    expect(saludoPorHora(5)).toBe('Buenos días');
    expect(saludoPorHora(11)).toBe('Buenos días');
    expect(saludoPorHora(12)).toBe('Buenas tardes');
    expect(saludoPorHora(18)).toBe('Buenas tardes');
    expect(saludoPorHora(19)).toBe('Buenas noches');
    expect(saludoPorHora(0)).toBe('Buenas noches');
    expect(saludoPorHora(4)).toBe('Buenas noches');
  });
});

describe('animación de Inicio', () => {
  it('solo una vez después del login', async () => {
    const { SesionService } = await import('../../core/sesion/sesion.service');
    const s = Object.create(SesionService.prototype) as InstanceType<typeof SesionService>;
    (s as unknown as { animarInicio: boolean }).animarInicio = false;
    expect(s.consumirAnimacionInicio()).toBe(false);          // F5 / sin login: no anima
    (s as unknown as { animarInicio: boolean }).animarInicio = true; // lo pone iniciarSesion()
    expect(s.consumirAnimacionInicio()).toBe(true);           // primera vez en Inicio
    expect(s.consumirAnimacionInicio()).toBe(false);          // regresar desde otro módulo
  });
});

describe('Bienvenida', () => {
  const abrir = (recienEntro: boolean) => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SesionService,
          useValue: { usuario: () => 'ANA', sesion: () => ({ cartera: 'LEGAL' }), consumirAnimacionInicio: () => recienEntro },
        },
      ],
    });
    const f = TestBed.createComponent(Bienvenida);
    f.componentRef.setInput('ayuda', 'Busca una cuenta');
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };

  it('muestra logo, saludo, campaña y qué hacer; anima solo al iniciar sesión', () => {
    const p = abrir(true);
    expect(p.querySelector('img')).not.toBeNull();
    expect(p.textContent).toContain(', ANA');
    expect(p.textContent).toContain('LEGAL');
    expect(p.textContent).toContain('Busca una cuenta');
    expect(p.querySelector('.animar')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(abrir(false).querySelector('.animar')).toBeNull();
  });
});
