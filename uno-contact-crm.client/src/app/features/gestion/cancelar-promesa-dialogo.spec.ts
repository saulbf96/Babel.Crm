import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PromesaResumen } from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { CancelarPromesaDialogo, DatosCancelarPromesa } from './cancelar-promesa-dialogo';

const PROMESA: PromesaResumen = {
  idPromesa: 40,
  monto: 500,
  fechaPromesa: '2026-12-20',
  lugarPago: null,
  fuenteIngreso: null,
  razonMora: null,
  notas: null,
  estatus: 'PENDIENTE',
  idGestion: 1,
  fechaRegistro: '2026-12-07T10:00:00',
  tipoPromesa: 'PROMESA DE PAGO',
};

function crear(pedirClave: boolean, promesa: PromesaResumen = PROMESA) {
  const servicio = { cancelarPromesa: vi.fn().mockResolvedValue({ autorizo: pedirClave ? 'MARIA' : null }) };
  const ref = { close: vi.fn() };
  const datos: DatosCancelarPromesa = { idCuenta: 10, cliente: 'JUAN PEREZ', promesa, pedirClave };
  TestBed.configureTestingModule({
    imports: [CancelarPromesaDialogo],
    providers: [
      { provide: GestionService, useValue: servicio },
      { provide: MatDialogRef, useValue: ref },
      { provide: MAT_DIALOG_DATA, useValue: datos },
    ],
  });
  const fixture = TestBed.createComponent(CancelarPromesaDialogo);
  fixture.detectChanges();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { fixture, c: fixture.componentInstance as any, servicio, ref, html: () => fixture.nativeElement as HTMLElement };
}

it('al gestor sin permiso le pide usuario y contraseña de quien autoriza', () => {
  const { html } = crear(true);
  expect(html().textContent).toContain('Autoriza (supervisor o administrador)');
  expect(html().querySelector('input[name="contrasenaAutoriza"]')).not.toBeNull();
});

it('a quien tiene el permiso no le pide clave', () => {
  const { html } = crear(false);
  expect(html().querySelector('input[name="contrasenaAutoriza"]')).toBeNull();
  expect(html().textContent).toContain('Confirmar cancelación');
});

it('si es negociación avisa que se cancela completa', () => {
  const { html } = crear(true, { ...PROMESA, numeroPagosNegociacion: 3 });
  expect(html().textContent).toContain('negociación de');
  expect(html().textContent).toContain('3 pagos');
});

it('sin motivo suficiente o sin clave no manda nada', async () => {
  const { c, servicio } = crear(true);
  c.motivo.set('corto');
  await c.confirmar();
  c.motivo.set('El cliente cambió la fecha');
  await c.confirmar(); // falta usuario y contraseña
  expect(servicio.cancelarPromesa).not.toHaveBeenCalled();
  expect(c.error()).toContain('quien autoriza');
});

it('manda motivo y clave, y se cierra con quién autorizó', async () => {
  const { c, servicio, ref } = crear(true);
  c.motivo.set('  El cliente cambió la fecha  ');
  c.aMayusculas('maria');
  c.contrasena.set('Clave123');

  await c.confirmar();

  expect(servicio.cancelarPromesa).toHaveBeenCalledWith(10, 40, {
    motivo: 'El cliente cambió la fecha',
    usuarioAutoriza: 'MARIA',
    contrasenaAutoriza: 'Clave123',
  });
  expect(ref.close).toHaveBeenCalledWith({ autorizo: 'MARIA' });
});

it('quien tiene el permiso manda sin clave', async () => {
  const { c, servicio } = crear(false);
  c.motivo.set('El cliente cambió la fecha');
  await c.confirmar();
  expect(servicio.cancelarPromesa).toHaveBeenCalledWith(10, 40, {
    motivo: 'El cliente cambió la fecha',
    usuarioAutoriza: null,
    contrasenaAutoriza: null,
  });
});

it('si rechaza la clave muestra el motivo, borra la contraseña y no se cierra', async () => {
  const { c, servicio, ref } = crear(true);
  servicio.cancelarPromesa.mockRejectedValue(
    new HttpErrorResponse({ status: 400, error: { title: 'Usuario y/o contraseña incorrectos.' } }),
  );
  c.motivo.set('El cliente cambió la fecha');
  c.aMayusculas('maria');
  c.contrasena.set('mala');

  await c.confirmar();

  expect(c.error()).toBe('Usuario y/o contraseña incorrectos.');
  expect(c.contrasena()).toBe('');
  expect(c.usuario()).toBe('MARIA');
  expect(ref.close).not.toHaveBeenCalled();
});
