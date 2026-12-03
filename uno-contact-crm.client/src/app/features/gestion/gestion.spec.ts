import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { GestionService } from '../../core/gestion/gestion.service';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { RecesoService } from '../../core/herramientas/receso.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { Gestion } from './gestion';
import { fechaLocal } from './gestion-reglas';

/** LUIS tiene abierta la cuenta 1; ANA la gestiona mientras tanto (02/12/2026). */
describe('Gestión: aviso mientras la cuenta está abierta', () => {
  const hoy = fechaLocal(new Date());
  const deAna = { usuario: 'ANA', fecha: `${hoy}T10:05:00`, resultado: 'PROMESA DE PAGO' };
  const enHistorial = { idGestion: 1, fechaInicio: `${hoy}T10:05:00`, tipoGestion: 'PROMESA DE PAGO', empleado: 'ANA' };

  let servicio: Record<string, ReturnType<typeof vi.fn>>;
  let avisos: Record<string, ReturnType<typeof vi.fn>>;
  let fixture: ComponentFixture<Gestion>;

  const presencia = (ahora: string, gestionesDesde: unknown[] = []) => ({ ahora, abierta: [], gestionesDesde });
  const franja = () => (fixture.nativeElement as HTMLElement).querySelector('.aviso-franja.gestionada-hoy');

  async function avanzar(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  async function abrirCuenta(): Promise<void> {
    fixture = TestBed.createComponent(Gestion);
    await avanzar(10);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const lista = () => vi.fn().mockResolvedValue([]);
    servicio = {
      tipos: lista(),
      opciones: lista(),
      reglas: vi.fn().mockResolvedValue(null),
      productividad: vi.fn().mockResolvedValue(null),
      cuenta: vi.fn().mockResolvedValue({ idCuenta: 1, numeroCuenta: 'PRUEBA-1', saldo: 100 }),
      datosCampana: lista(),
      telefonos: lista(),
      gestiones: lista(),
      promesas: lista(),
      demograficos: lista(),
      presencia: vi.fn().mockResolvedValue(presencia('A')),
      liberar: vi.fn().mockResolvedValue(null),
    };
    avisos = { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: GestionService, useValue: servicio },
        { provide: HerramientasService, useValue: { agenda: lista(), notas: lista(), negociaciones: lista() } },
        { provide: RecesoService, useValue: { activo: signal(null), tipos: signal([]), ocupado: signal(false) } },
        { provide: SesionService, useValue: { sesion: signal({ cartera: 'PRUEBA' }), tienePermiso: () => true } },
        { provide: AvisosService, useValue: avisos },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ id: '1' }) } } },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('a los 15 s sale la franja y el historial se actualiza solo, sin borrar la captura', async () => {
    await abrirCuenta();
    expect(franja()).toBeNull();
    const pantalla = fixture.componentInstance as unknown as {
      comentarioEditado: ReturnType<typeof signal<string | null>>;
      idTelefono: ReturnType<typeof signal<number | null>>;
      gestiones: () => unknown[];
    };
    pantalla.comentarioEditado.set('lo que LUIS lleva escrito');
    pantalla.idTelefono.set(7);

    servicio['gestiones'].mockResolvedValue([enHistorial]);
    servicio['presencia'].mockResolvedValue(presencia('B', [deAna]));
    await avanzar(15_000);
    expect(pantalla.gestiones()).toEqual([enHistorial]);
    expect(pantalla.comentarioEditado()).toBe('lo que LUIS lleva escrito');
    expect(pantalla.idTelefono()).toBe(7);
    expect(servicio['presencia']).toHaveBeenLastCalledWith(1, 'A', true);
    expect(franja()?.textContent).toContain('Acaban de gestionar esta cuenta: ANA a las 10:05 (Promesa de pago).');

    // Sin nada nuevo no se vuelve a pedir el historial en cada latido.
    const consultas = servicio['gestiones'].mock.calls.length;
    await avanzar(15_000);
    expect(servicio['gestiones'].mock.calls.length).toBe(consultas);

    servicio['presencia'].mockResolvedValue(presencia('C'));
    franja()!.querySelector('button')!.click();
    await avanzar(10);

    expect(pantalla.comentarioEditado()).toBe('lo que LUIS lleva escrito');
    expect(franja()?.textContent).toContain('ya se gestionó hoy 1 vez');
    expect(franja()?.querySelector('button')).toBeNull();

    await avanzar(15_000);
    expect(servicio['presencia']).toHaveBeenLastCalledWith(1, 'C', true); // solo busca lo posterior a lo ya visto
  });



  it('si no se pudo actualizar el historial, lo reintenta en el siguiente latido', async () => {
    await abrirCuenta();
    servicio['presencia'].mockResolvedValue(presencia('B', [deAna]));
    servicio['gestiones'].mockRejectedValueOnce(new Error('sin red')).mockResolvedValue([enHistorial]);
    await avanzar(15_000);
    expect(franja()).toBeNull();
    await avanzar(15_000);
    expect(franja()?.textContent).toContain('ANA a las 10:05');
    expect((fixture.componentInstance as unknown as { gestiones: () => unknown[] }).gestiones()).toEqual([enHistorial]);
  });

  it('al abrir una cuenta ya gestionada hoy: solo la franja azul, sin ventana', async () => {
    servicio['gestiones'].mockResolvedValue([enHistorial]);
    await abrirCuenta();
    expect(franja()?.textContent).toContain('ya se gestionó hoy 1 vez');
    expect(avisos['aviso']).not.toHaveBeenCalled();
  });

  it('si falla la revisión automática, la franja que ya estaba se conserva', async () => {
    await abrirCuenta();
    servicio['presencia'].mockResolvedValue(presencia('B', [deAna]));
    await avanzar(15_000);
    servicio['presencia'].mockRejectedValue(new Error('sin red'));
    await avanzar(15_000);
    expect(franja()?.textContent).toContain('ANA a las 10:05');
    expect(avisos['error']).not.toHaveBeenCalled();
  });

  describe('Cerrar cuenta (X)', () => {
    const boton = (texto: string) =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === texto || b.textContent?.trim() === texto,
      );
    const bienvenida = () => (fixture.nativeElement as HTMLElement).querySelector('app-bienvenida');
    const pantalla = () =>
      fixture.componentInstance as unknown as {
        contacto: ReturnType<typeof signal<string | null>>;
        tMuerto: ReturnType<typeof signal<number>>;
      };

    beforeEach(() =>
      TestBed.overrideProvider(SesionService, {
        useValue: { sesion: signal({ cartera: 'PRUEBA' }), usuario: () => 'LUIS', tienePermiso: () => true, consumirAnimacionInicio: () => false },
      }),
    );

    it('sin captura limpia de inmediato, libera la cuenta y deja el cursor en el buscador', async () => {
      await abrirCuenta();
      document.body.appendChild(fixture.nativeElement);
      pantalla().tMuerto.set(40);
      boton('Cerrar cuenta')!.click();
      await avanzar(0);
      expect(bienvenida()).not.toBeNull();
      expect(servicio['liberar']).toHaveBeenCalledWith(1);
      expect(document.activeElement?.id).toBe('buscar-cuenta');
      expect(pantalla().tMuerto()).toBe(40);

      const latidos = servicio['presencia'].mock.calls.length;
      await avanzar(15_000);
      expect(servicio['presencia'].mock.calls.length).toBe(latidos);
    });

    it('con una gestión a medias pregunta antes', async () => {
      await abrirCuenta();
      pantalla().contacto.set('titular');
      boton('Cerrar cuenta')!.click();
      await avanzar(0);
      expect(bienvenida()).toBeNull();
      boton('Seguir aquí')!.click();
      await avanzar(0);
      expect(pantalla().contacto()).toBe('titular');
      expect(boton('Cerrar sin guardar')).toBeUndefined();

      boton('Cerrar cuenta')!.click();
      await avanzar(0);
      boton('Cerrar sin guardar')!.click();
      await avanzar(0);
      expect(bienvenida()).not.toBeNull();
      expect(pantalla().contacto()).toBeNull();
    });

    it('si la cierra antes de que responda "en uso", no queda marcada', async () => {
      let responder!: (p: unknown) => void;
      servicio['presencia'].mockReturnValue(new Promise((r) => (responder = r)));
      await abrirCuenta();
      boton('Cerrar cuenta')!.click();
      responder(presencia('A'));
      await avanzar(0);
      expect(servicio['liberar']).toHaveBeenCalledWith(1);
      await avanzar(15_000);
      expect(servicio['presencia']).toHaveBeenCalledTimes(1);
    });
  });

  describe('Negociar', () => {
    const promesa = { idTipoGestion: 2, nombre: 'PROMESA DE PAGO', contacto: 'TITULAR', orden: 1, accion: 'PROMESA' };
    const otro = { idTipoGestion: 6, nombre: 'SIN ACUERDO', contacto: 'TITULAR', orden: 2, accion: 'COMENTARIO' };
    const plan = {
      saldo: 100,
      descuento: 20,
      final: 80,
      frecuencia: 'SEMANAL',
      pagos: [
        { numero: 1, fecha: hoy, monto: 40 },
        { numero: 2, fecha: '2099-01-01', monto: 40 },
      ],
    };
    interface Pantalla {
      negociar(): void;
      guardar(): Promise<void>;
      elegirResultado(t: unknown): void;
      idTelefono: ReturnType<typeof signal<number | null>>;
      razonMora: ReturnType<typeof signal<string>>;
      comentario(): string;
      monto(): number | null;
      negociacion(): unknown;
      error(): string;
    }

    async function conPlan(): Promise<Pantalla> {
      servicio['tipos'].mockResolvedValue([promesa, otro]);
      servicio['telefonos'].mockResolvedValue([{ idTelefono: 7, numero: '5512345678' }]);
      servicio['registrarGestion'] = vi.fn().mockResolvedValue({ id: 55, mensaje: '' });
      servicio['registrarPromesa'] = vi.fn().mockResolvedValue({ id: 9, mensaje: '' });
      await abrirCuenta();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(plan) } as never);
      const p = fixture.componentInstance as unknown as Pantalla;
      p.idTelefono.set(7);
      p.razonMora.set('DESEMPLEO');
      p.negociar();
      await avanzar(0);
      return p;
    }

    it('llena la promesa con el primer pago y se guarda todo con la gestión', async () => {
      const p = await conPlan();
      expect(p.monto()).toBe(40);
      expect(p.comentario()).toContain('20 % DE DESCUENTO: PAGA $80.00 DE $100.00 EN 2 PAGOS');

      await p.guardar();
      expect(p.error()).toBe('');
      expect(servicio['registrarPromesa']).toHaveBeenCalledWith(
        expect.objectContaining({
          idGestion: 55,
          monto: 40,
          fechaPromesa: hoy,
          negociacion: { saldo: 100, porcentajeDescuento: 20, frecuencia: 'SEMANAL', pagos: plan.pagos },
        }),
      );
    });

    it('si el saldo cambió, no guarda ni la gestión', async () => {
      const p = await conPlan();
      servicio['cuenta'].mockResolvedValue({ idCuenta: 1, numeroCuenta: 'PRUEBA-1', saldo: 150 });
      await p.guardar();
      expect(p.error()).toContain('El saldo de la cuenta cambió');
      expect(servicio['registrarGestion']).not.toHaveBeenCalled();
    });

    it('si al final el cliente no acepta (otro resultado), se quita la negociación', async () => {
      const p = await conPlan();
      p.elegirResultado(otro);
      expect(p.negociacion()).toBeNull();
      expect(p.monto()).toBeNull();
    });
  });
});
