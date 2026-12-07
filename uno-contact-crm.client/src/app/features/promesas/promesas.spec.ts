import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PromesaAdmin, PromesasService } from '../../core/promesas/promesas.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { Promesas } from './promesas';

function promesa(cambios: Partial<PromesaAdmin> = {}): PromesaAdmin {
  return {
    idPromesa: 1,
    idCuenta: 10,
    numeroCuenta: '1-99-9999-999999',
    nombreCliente: 'JUAN PEREZ',
    cartera: 'LEGAL',
    gestor: 'PEDRO',
    monto: 500,
    fechaPromesa: '2026-12-20',
    tipoPromesa: 'PROMESA DE PAGO',
    estatus: 'ACTIVA',
    fechaRegistro: '2026-12-07T10:00:00',
    idNegociacion: null,
    numeroPagos: null,
    montoFinal: null,
    deBabel: false,
    fechaCancelacion: null,
    usuarioCancelacion: null,
    motivoCancelacion: null,
    ...cambios,
  };
}

async function crear(lista: PromesaAdmin[]) {
  const servicio = {
    consultar: vi.fn().mockResolvedValue(lista),
    cancelar: vi.fn().mockResolvedValue(undefined),
    cancelarNegociacion: vi.fn().mockResolvedValue(undefined),
  };
  const avisos = { exito: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    imports: [Promesas],
    providers: [
      { provide: PromesasService, useValue: servicio },
      { provide: AvisosService, useValue: avisos },
      { provide: SesionService, useValue: { cartera: signal('LEGAL'), esRoot: signal(false) } },
    ],
  });
  const fixture = TestBed.createComponent(Promesas);
  await fixture.whenStable();
  fixture.detectChanges();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = fixture.componentInstance as any;
  return { fixture, c, servicio, avisos, html: () => fixture.nativeElement as HTMLElement };
}

it('al abrir carga las activas y muestra la tabla', async () => {
  const { servicio, html } = await crear([promesa()]);

  expect(servicio.consultar).toHaveBeenCalledWith('Activas', 'Todo', '');
  expect(html().textContent).toContain('JUAN PEREZ');
  expect(html().querySelector('.chip.promesa')).not.toBeNull();
  expect(html().textContent).toContain('Activa');
  expect(html().querySelector('.btn-baja-linea')).not.toBeNull();
});

it('una cancelada muestra quién y por qué, y no tiene botón Cancelar', async () => {
  const { html } = await crear([
    promesa({ estatus: 'CANCELADA', fechaCancelacion: '2026-12-07T11:00:00', usuarioCancelacion: 'ADMIN', motivoCancelacion: 'El cliente cambió la fecha' }),
  ]);

  expect(html().textContent).toContain('Cancelada');
  expect(html().textContent).toContain('ADMIN');
  expect(html().textContent).toContain('El cliente cambió la fecha');
  expect(html().querySelector('.btn-baja-linea')).toBeNull();
});

it('cambiar el filtro consulta otra vez al servidor', async () => {
  const { c, servicio } = await crear([]);

  c.cambiarEstatus('Canceladas');
  await vi.waitFor(() => expect(servicio.consultar).toHaveBeenLastCalledWith('Canceladas', 'Todo', ''));

  c.cambiarTipo('Negociaciones');
  await vi.waitFor(() => expect(servicio.consultar).toHaveBeenLastCalledWith('Canceladas', 'Negociaciones', ''));
});

it('una negociación se ve con su etiqueta, y la de BABEL dice De BABEL', async () => {
  const { html } = await crear([
    promesa({ idNegociacion: 5, numeroPagos: 3 }),
    promesa({ idPromesa: null, idNegociacion: 6, numeroPagos: 9, deBabel: true }),
  ]);

  expect(html().querySelectorAll('.chip.negociacion').length).toBe(2);
  expect(html().textContent).toContain('3 pagos');
  expect(html().textContent).toContain('De BABEL');
});

it('cancelar una negociación de BABEL usa su propio camino, no el de promesas', async () => {
  const { c, servicio } = await crear([]);
  c.seleccionada.set(promesa({ idPromesa: null, idNegociacion: 6, deBabel: true }));
  c.formulario.setValue({ motivo: 'Negociación vieja de BABEL' });

  await c.confirmar();

  expect(servicio.cancelarNegociacion).toHaveBeenCalledWith(6, 'Negociación vieja de BABEL');
  expect(servicio.cancelar).not.toHaveBeenCalled();
});

it('buscar espera a que deje de escribir y consulta una sola vez', async () => {
  const { c, servicio } = await crear([]);
  servicio.consultar.mockClear();
  vi.useFakeTimers();
  try {

    c.filtrar('ju');
    c.filtrar('juan');
    expect(servicio.consultar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);

    expect(servicio.consultar).toHaveBeenCalledTimes(1);
    expect(servicio.consultar).toHaveBeenCalledWith('Activas', 'Todo', 'juan');
  } finally {
    vi.useRealTimers();
  }
});

it('cancelar exige motivo de al menos 10 caracteres', async () => {
  const { c, servicio } = await crear([promesa()]);
  c.seleccionada.set(promesa());
  c.formulario.setValue({ motivo: 'corto' });

  await c.confirmar();

  expect(servicio.cancelar).not.toHaveBeenCalled();
});

it('cancelar manda el motivo recortado, avisa y recarga', async () => {
  const { c, servicio, avisos } = await crear([promesa({ idNegociacion: 5, numeroPagos: 3 })]);
  servicio.consultar.mockClear();
  c.seleccionada.set(promesa({ idPromesa: 7, idNegociacion: 5, numeroPagos: 3 }));
  c.formulario.setValue({ motivo: '  El cliente cambió la fecha  ' });

  await c.confirmar();

  expect(servicio.cancelar).toHaveBeenCalledWith(7, 'El cliente cambió la fecha');
  expect(avisos.exito.mock.calls[0][0]).toContain('negociación de 3 pagos');
  expect(servicio.consultar).toHaveBeenCalled();
});

it('si el servidor rechaza, muestra su mensaje en la ventana', async () => {
  const { c, servicio } = await crear([promesa()]);
  servicio.cancelar.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { title: 'La promesa ya estaba cancelada.' } }));
  c.seleccionada.set(promesa());
  c.formulario.setValue({ motivo: 'El cliente cambió la fecha' });

  await c.confirmar();

  expect(c.error()).toBe('La promesa ya estaba cancelada.');
});
