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
import { REGLA_ABIERTA, REGLA_INICIAL } from './negociacion-reglas';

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
      cuenta: vi.fn().mockResolvedValue({ idCuenta: 1, numeroCuenta: 'PRUEBA-1', saldo: 100, activo: true }),
      datosCampana: lista(),
      telefonos: lista(),
      gestiones: lista(),
      promesas: lista(),
      demograficos: lista(),
      pagosReportados: lista(),
      presencia: vi.fn().mockResolvedValue(presencia('A')),
      liberar: vi.fn().mockResolvedValue(null),
    };
    avisos = { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: GestionService, useValue: servicio },
        { provide: HerramientasService, useValue: { agenda: lista(), negociaciones: lista() } },
        { provide: RecesoService, useValue: { activo: signal(null), tipos: signal([]), ocupado: signal(false) } },
        { provide: SesionService, useValue: { sesion: signal({ cartera: 'PRUEBA' }), tienePermiso: () => true, esRoot: () => false } },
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

  it('cuenta que ya no viene en la carga de hoy: franja de solo consulta y nada para capturar (11/12/2026)', async () => {
    servicio['cuenta'].mockResolvedValue({ idCuenta: 1, numeroCuenta: 'PRUEBA-1', saldo: 100, activo: false });
    await abrirCuenta();
    const html = fixture.nativeElement as HTMLElement;
    const boton = (texto: string) => [...html.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) ?? null;
    expect(html.querySelector('[role="alert"]')?.textContent).toContain('Esta cuenta ya no viene en la asignación de hoy');
    expect(html.querySelector('[aria-label="Historial de la cuenta"]')).not.toBeNull();
    expect(boton('Guardar gestión')).toBeNull();
    expect(boton('Agregar teléfono')).toBeNull();
    expect(html.querySelector('textarea')).toBeNull();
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
        useValue: { sesion: signal({ cartera: 'PRUEBA' }), usuario: () => 'LUIS', tienePermiso: () => true, esRoot: () => false, consumirAnimacionInicio: () => false },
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
      pantalla().contacto.set('si');
      boton('Cerrar cuenta')!.click();
      await avanzar(0);
      expect(bienvenida()).toBeNull();
      boton('Seguir aquí')!.click();
      await avanzar(0);
      expect(pantalla().contacto()).toBe('si');
      expect(boton('Cerrar sin guardar')).toBeUndefined();

      boton('Cerrar cuenta')!.click();
      await avanzar(0);
      boton('Cerrar sin guardar')!.click();
      await avanzar(0);
      expect(bienvenida()).not.toBeNull();
      expect(pantalla().contacto()).toBeNull();
    });

    it('al abrir otra cuenta con una gestión a medias también pregunta', async () => {
      await abrirCuenta();
      const p = fixture.componentInstance as unknown as { elegir(c: unknown): Promise<void> };
      const otra = { idCuenta: 2, numeroCuenta: 'PRUEBA-2' };
      pantalla().contacto.set('si');

      await p.elegir({ idCuenta: 1, numeroCuenta: 'PRUEBA-1' }); // la misma: no se borra ni pregunta
      await avanzar(0);
      expect(boton('Seguir aquí')).toBeUndefined();
      expect(pantalla().contacto()).toBe('si');

      await p.elegir(otra);
      await avanzar(0);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('¿Abrir la cuenta PRUEBA-2?');
      boton('Seguir aquí')!.click();
      await avanzar(0);
      expect(pantalla().contacto()).toBe('si');
      expect(servicio['cuenta']).not.toHaveBeenCalledWith(2);

      await p.elegir(otra);
      await avanzar(0);
      servicio['cuenta'].mockResolvedValue({ idCuenta: 2, numeroCuenta: 'PRUEBA-2', saldo: 100 });
      boton('Abrir sin guardar')!.click();
      await avanzar(10);
      expect(servicio['cuenta']).toHaveBeenCalledWith(2);
      expect(pantalla().contacto()).toBeNull();
      expect(boton('Seguir aquí')).toBeUndefined();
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

  it('agregar un teléfono durante la llamada no cambia el que se está marcando', async () => {
    await abrirCuenta();
    const p = fixture.componentInstance as unknown as { abrirTelefono(): void; idTelefono: ReturnType<typeof signal<number | null>> };
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of('5512345678') } as never);
    servicio['telefonos'].mockResolvedValue([
      { idTelefono: 9, numero: '5512345678', activo: true, deQuien: { pertenece: 'REFERIDO', parentesco: 'Hermano(a)', nota: 'Marcar más tarde' } },
    ]);
    p.idTelefono.set(7);
    p.abrirTelefono();
    await avanzar(10);
    expect(p.idTelefono()).toBe(7);
    const texto = (fixture.nativeElement as HTMLElement).textContent;
    expect(texto).toContain('Referido: Hermano(a)');
    expect(texto).toContain('Marcar más tarde');

    p.idTelefono.set(null);
    p.abrirTelefono();
    await avanzar(10);
    expect(p.idTelefono()).toBe(9);
  });

  describe('Negociar', () => {
    const carpeta = { idTipoGestion: 2, idPadre: null, nombre: 'PROMESA DE PAGO', contacto: 'TITULAR', accion: 'COMENTARIO' };
    const promesa = { idTipoGestion: 37, idPadre: 2, nombre: 'CON DESCUENTO', contacto: 'TITULAR', accion: 'PROMESA', regla: REGLA_ABIERTA };
    const otro = { idTipoGestion: 6, idPadre: null, nombre: 'SIN ACUERDO', contacto: 'TITULAR', accion: 'COMENTARIO' };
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
      elegirOpcion(nivel: number, t: unknown): void;
      idTelefono: ReturnType<typeof signal<number | null>>;
      razonMora: ReturnType<typeof signal<string>>;
      comentario(): string;
      monto(): number | null;
      negociacion(): unknown;
      error(): string;
    }

    async function conPlan(): Promise<Pantalla> {
      servicio['tipos'].mockResolvedValue([carpeta, promesa, otro]);
      servicio['telefonos'].mockResolvedValue([{ idTelefono: 7, numero: '5512345678' }]);
      servicio['registrarGestion'] = vi.fn().mockResolvedValue({ id: 55, mensaje: '' });
      servicio['registrarPromesa'] = vi.fn().mockResolvedValue({ id: 9, mensaje: '' });
      await abrirCuenta();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(plan) } as never);
      const p = fixture.componentInstance as unknown as Pantalla;
      p.idTelefono.set(7);
      p.negociar();
      p.razonMora.set('DESEMPLEO');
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
          idTipoGestion: 37,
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
      p.elegirOpcion(0, otro);
      expect(p.negociacion()).toBeNull();
      expect(p.monto()).toBeNull();
    });
  });

  describe('Árbol de tipificación', () => {
    const t = (idTipoGestion: number, idPadre: number | null, nombre: string, contacto: string, accion = 'COMENTARIO', mas = {}) => ({ idTipoGestion, idPadre, nombre, contacto, accion, ...mas });
    const varios = { ...REGLA_INICIAL, pagosMaximo: 60, frecuencias: ['SEMANAL', 'MENSUAL'] };
    const promesas = (id: number, padre: number, contacto: string) => [
      t(id, padre, 'PLAN DE PAGOS', contacto, 'PROMESA', { regla: { ...varios, inicial: 'OBLIGATORIO' } }),
      t(id + 1, padre, 'PARCIAL', contacto, 'PROMESA', { regla: REGLA_INICIAL }),
      t(id + 2, padre, 'RECURRENTE', contacto, 'PROMESA', { regla: { ...varios, pagosMinimo: 2 } }),
      t(id + 3, padre, 'LIQUIDACIÓN TOTAL', contacto, 'PROMESA', { regla: { ...REGLA_INICIAL, calculo: 'SALDO' } }),
      t(id + 4, padre, 'LIQUIDACIÓN CON DESCUENTO', contacto, 'PROMESA', { regla: REGLA_ABIERTA }),
    ];
    const arbol = [
      t(3, null, 'REPORTE DE PAGO', 'TITULAR', 'PAGO'),
      t(2, null, 'PROMESA DE PAGO', 'TITULAR'),
      t(30, null, 'TERCERO', 'TERCERO'),
      t(31, null, 'ACLARACIÓN', 'TITULAR'),
      t(5, null, 'NO CONTESTA', 'NO'),
      ...promesas(33, 2, 'TITULAR'),
      t(14, 30, 'SE RESPONSABILIZA DEL PAGO', 'TERCERO'),
      t(15, 30, 'RECADO', 'TERCERO', 'COMENTARIO', {
        campos: [
          { etiqueta: 'Parentesco', tipo: 'LISTA', obligatorio: true, opciones: ['Mamá', 'Otro'] },
          { etiqueta: 'Dejó fecha', tipo: 'FECHA', obligatorio: false },
        ],
      }),
      ...promesas(38, 14, 'TERCERO'),
      t(20, 31, 'FRAUDE', 'TITULAR'),
    ];
    interface Pantalla {
      guardar(): Promise<void>;
      error(): string;
      comentario(): string;
      [campo: string]: unknown;
    }
    const captura = () => (fixture.nativeElement as HTMLElement).querySelector('.captura')!;
    const botones = () => [...captura().querySelectorAll<HTMLButtonElement>('button.opcion')].map((b) => b.textContent!.trim());
    const clic = async (texto: string) => {
      [...captura().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === texto)!.click();
      await avanzar(0);
    };
    const etiquetas = () => [...captura().querySelectorAll('.promesa label')].map((l) => l.childNodes[0].textContent!.trim());
    const poner = (p: Pantalla, datos: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(datos)) (p[k] as { set(x: unknown): void }).set(v);
    };

    async function iniciar(): Promise<Pantalla> {
      servicio['tipos'].mockResolvedValue(arbol);
      servicio['telefonos'].mockResolvedValue([{ idTelefono: 7, numero: '5512345678', activo: true }]);
      servicio['registrarGestion'] = vi.fn().mockResolvedValue({ id: 55, mensaje: '' });
      servicio['registrarPromesa'] = vi.fn().mockResolvedValue({ id: 9, mensaje: '' });
      await abrirCuenta();
      const p = fixture.componentInstance as unknown as Pantalla;
      poner(p, { idTelefono: 7 });
      return p;
    }

    it('campaña sin árbol: avisa en vez de dejar el paso vacío', async () => {
      const p = await iniciar();
      servicio['tipos'].mockResolvedValue([]);
      (p['arbol'] as { set(x: unknown): void }).set([]);
      await clic('Sí');
      expect(captura().querySelector('[role=alert]')?.textContent).toContain('aún no tiene tipificaciones');
      expect(botones()).toEqual(['Sí', 'No']);
    });

    it('sin opciones para «No»: lo dice', async () => {
      const p = await iniciar();
      (p['arbol'] as { set(x: unknown): void }).set(arbol.filter((x) => x.contacto !== 'NO'));
      await clic('No');
      expect(captura().querySelector('[role=alert]')?.textContent).toContain('no tiene opciones para “No”');
    });

    it('cada nivel depende del anterior y cambiarlo borra lo de abajo', async () => {
      const p = await iniciar();
      await clic('No');
      expect(botones()).toEqual(['Sí', 'No', 'No contesta']);
      await clic('Sí');
      expect(botones()).toEqual(['Sí', 'No', 'Reporte de pago', 'Promesa de pago', 'Tercero', 'Aclaración']);
      await clic('Tercero');
      expect(botones().slice(6)).toEqual(['Se responsabiliza del pago', 'Recado']);
      await p.guardar();
      expect(p.error()).toBe('Elige una opción de Tercero.');

      await clic('Se responsabiliza del pago');
      expect(botones().slice(8)).toEqual(['Plan de pagos', 'Parcial', 'Recurrente', 'Liquidación total', 'Liquidación con descuento']);
      await p.guardar();
      expect(p.error()).toBe('Elige una opción de Se responsabiliza del pago.');

      await clic('Aclaración');
      expect(botones().slice(6)).toEqual(['Fraude']);
      await clic('Fraude');
      await p.guardar();
      expect(servicio['registrarGestion']).toHaveBeenCalledWith(expect.objectContaining({ idTipoGestion: 20, pago: null }));
      expect(servicio['registrarPromesa']).not.toHaveBeenCalled();
    });

    it('doble clic en Guardar mientras el servidor revisa la cuenta: se guarda UNA sola vez (14/12/2026)', async () => {
      const p = await iniciar();
      await clic('No');
      await clic('No contesta');
      let responder!: (v: unknown) => void;
      servicio['presencia'].mockReturnValue(new Promise((r) => (responder = r)));
      const primero = p.guardar();
      const segundo = p.guardar(); // el segundo clic llega mientras el primero espera al servidor
      responder(presencia('A'));
      await Promise.all([primero, segundo]);
      await avanzar(0);
      expect(servicio['presencia']).toHaveBeenCalled();
      expect(servicio['registrarGestion']).toHaveBeenCalledTimes(1);
    });

    it('reporte de pago: monto, día y medio, en la misma gestión', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Reporte de pago');
      expect(etiquetas()).toEqual(['Monto', 'Día en que pagó', 'Medio de pago']);
      await p.guardar();
      expect(p.error()).toContain('monto');
      poner(p, { monto: 350, fechaPago: hoy, lugar: 'SPEI' });
      await p.guardar();
      expect(servicio['registrarGestion']).toHaveBeenCalledWith(
        expect.objectContaining({ idTipoGestion: 3, pago: { monto: 350, fecha: hoy, medioPago: 'SPEI' } }),
      );
    });

    it('plan de pagos (por un tercero): inicial, cada cuándo, cuántos y monto', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Tercero');
      await clic('Se responsabiliza del pago');
      await clic('Plan de pagos');
      expect(etiquetas().slice(0, 5)).toEqual(['Pago inicial', 'Fecha del pago inicial', 'Monto de cada pago', 'Cada cuándo paga', 'Cuántos pagos']);
      poner(p, { inicial: 20, fechaPromesa: hoy, montoPago: 15, frecuencia: 'SEMANAL', razonMora: 'DESEMPLEO' });
      await p.guardar();
      expect(p.error()).toContain('cuántos pagos');
      poner(p, { numeroPagos: 2 });
      expect(p.comentario()).toContain('PLAN DE PAGOS: PAGA $50.00 EN 3 PAGOS');
      await p.guardar();
      const promesa = servicio['registrarPromesa'].mock.calls[0][0];
      expect(promesa).toMatchObject({ idTipoGestion: 38, monto: 20, fechaPromesa: hoy });
      expect(promesa.negociacion).toMatchObject({ saldo: 100, porcentajeDescuento: 0, frecuencia: 'SEMANAL' });
      expect(promesa.negociacion.pagos.map((x: { numero: number; monto: number }) => [x.numero, x.monto])).toEqual([[0, 20], [1, 15], [2, 15]]);
    });

    it('recurrente pide monto y periodos; parcial, un solo pago', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Promesa de pago');
      await clic('Recurrente');
      expect(etiquetas().slice(0, 4)).toEqual(['Fecha del primer pago', 'Monto de cada pago', 'Cada cuándo paga', 'Cuántos pagos']);
      poner(p, { montoPago: 10, numeroPagos: 3 });
      await clic('Parcial');
      expect(etiquetas().slice(0, 3)).toEqual(['Monto', 'Fecha de pago', 'Dónde va a pagar']);
      poner(p, { monto: 30, fechaPromesa: hoy, razonMora: 'DESEMPLEO' });
      await p.guardar();
      expect(servicio['registrarPromesa']).toHaveBeenCalledWith(expect.objectContaining({ idTipoGestion: 34, monto: 30, negociacion: null }));
    });

    it('liquidación total toma el saldo; si cambió, no guarda nada', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Promesa de pago');
      await clic('Liquidación total');
      expect((p['monto'] as () => number)()).toBe(100);
      poner(p, { fechaPromesa: hoy, razonMora: 'DESEMPLEO' });
      servicio['cuenta'].mockResolvedValue({ idCuenta: 1, numeroCuenta: 'PRUEBA-1', saldo: 150 });
      await p.guardar();
      expect(p.error()).toContain('El saldo de la cuenta cambió');
      expect(servicio['registrarGestion']).not.toHaveBeenCalled();
    });

    it('liquidación con descuento pide calcularlo antes de guardar', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Promesa de pago');
      await clic('Liquidación con descuento');
      expect(etiquetas()).toEqual([]);
      await p.guardar();
      expect(p.error()).toContain('Calcula los pagos');
    });

    it('las preguntas de la opción se contestan y se guardan con la gestión', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Tercero');
      await clic('Recado');
      await p.guardar();
      expect(p.error()).toBe('Contesta “Parentesco”.');
      const lista = captura().querySelector<HTMLSelectElement>('.preguntas select')!;
      lista.selectedIndex = 1;
      lista.dispatchEvent(new Event('change'));
      await p.guardar();
      expect(servicio['registrarGestion']).toHaveBeenCalledWith(
        expect.objectContaining({ idTipoGestion: 15, respuestas: [{ etiqueta: 'Parentesco', valor: 'Mamá' }] }),
      );
    });

    it('la campaña decide cuántas promesas activas caben', async () => {
      servicio['promesas'].mockResolvedValue([{ idPromesa: 1, monto: 50, fechaPromesa: '2099-01-01', estatus: 'PENDIENTE' }]);
      const p = await iniciar();
      await clic('Sí');
      await clic('Promesa de pago');
      await clic('Parcial');
      expect(captura().textContent).toContain('ya tiene una promesa activa por $50.00');
      (p['reglas'] as { update(f: (r: object) => object): void }).update((r) => ({ ...r, promesasActivasMaximo: 2 }));
      await avanzar(0);
      expect(etiquetas().slice(0, 2)).toEqual(['Monto', 'Fecha de pago']);
    });

    it('si cambiaron la opción en Configuración mientras capturaba, no guarda nada', async () => {
      const p = await iniciar();
      await clic('Sí');
      await clic('Promesa de pago');
      await clic('Parcial');
      poner(p, { monto: 30, fechaPromesa: hoy, razonMora: 'DESEMPLEO' });
      servicio['tipos'].mockResolvedValue(arbol.map((x) => (x.idTipoGestion === 34 ? { ...x, regla: { ...REGLA_INICIAL, lugarPago: 'OBLIGATORIO' } } : x)));
      await p.guardar();
      expect(p.error()).toContain('Cambiaron “Parcial”');
      expect(servicio['registrarGestion']).not.toHaveBeenCalled();
    });
  });
});
