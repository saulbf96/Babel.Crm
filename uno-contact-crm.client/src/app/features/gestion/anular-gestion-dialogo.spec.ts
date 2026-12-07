import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { GestionResumen } from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { AnularGestionDialogo, DatosAnularGestion } from './anular-gestion-dialogo';

const GESTION: GestionResumen = {
  idGestion: 500,
  idTipoGestion: 3,
  tipoGestion: 'NO CONTESTA',
  comentario: null,
  telefonoMarcado: '5512345678',
  inbound: false,
  fechaInicio: '2026-12-07T10:00:00',
  fechaFin: null,
  tiempoLlamadaSegundos: null,
  tiempoEscrituraSegundos: null,
  empleado: 'PEDRO',
};

function crear(pedirClave: boolean, tienePromesa = false) {
  const servicio = { anularGestion: vi.fn().mockResolvedValue({ autorizo: pedirClave ? 'MARIA' : null, promesasCanceladas: 0 }) };
  const ref = { close: vi.fn() };
  const datos: DatosAnularGestion = { idCuenta: 10, cliente: 'JUAN PEREZ', gestion: GESTION, tienePromesa, pedirClave };
  TestBed.configureTestingModule({
    imports: [AnularGestionDialogo],
    providers: [
      { provide: GestionService, useValue: servicio },
      { provide: MatDialogRef, useValue: ref },
      { provide: MAT_DIALOG_DATA, useValue: datos },
    ],
  });
  const fixture = TestBed.createComponent(AnularGestionDialogo);
  fixture.detectChanges();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { c: fixture.componentInstance as any, servicio, ref, html: () => fixture.nativeElement as HTMLElement };
}

it('sin permiso pide la clave de quien autoriza; con permiso no', () => {
  expect(crear(true).html().querySelector('input[name="contrasenaAutoriza"]')).not.toBeNull();
  TestBed.resetTestingModule();
  expect(crear(false).html().querySelector('input[name="contrasenaAutoriza"]')).toBeNull();
});

it('avisa que su promesa se cancela también', () => {
  expect(crear(true, true).html().textContent).toContain('Su promesa se cancela también');
});

it('sin motivo o sin clave no manda nada', async () => {
  const { c, servicio } = crear(true);
  c.motivo.set('corto');
  await c.confirmar();
  c.motivo.set('Se guardó en la cuenta equivocada');
  await c.confirmar();
  expect(servicio.anularGestion).not.toHaveBeenCalled();
});

it('manda motivo y clave y se cierra con el resultado', async () => {
  const { c, servicio, ref } = crear(true);
  c.motivo.set(' Se guardó en la cuenta equivocada ');
  c.aMayusculas('maria');
  c.contrasena.set('Clave123');
  await c.confirmar();
  expect(servicio.anularGestion).toHaveBeenCalledWith(10, 500, {
    motivo: 'Se guardó en la cuenta equivocada',
    usuarioAutoriza: 'MARIA',
    contrasenaAutoriza: 'Clave123',
  });
  expect(ref.close).toHaveBeenCalledWith({ autorizo: 'MARIA', promesasCanceladas: 0 });
});

it('si la base la rechaza muestra el mensaje y borra la contraseña', async () => {
  const { c, servicio, ref } = crear(true);
  servicio.anularGestion.mockRejectedValue(
    new HttpErrorResponse({ status: 400, error: { title: 'Solo se pueden anular gestiones registradas hoy.' } }),
  );
  c.motivo.set('Se guardó en la cuenta equivocada');
  c.aMayusculas('maria');
  c.contrasena.set('Clave123');
  await c.confirmar();
  expect(c.error()).toBe('Solo se pueden anular gestiones registradas hoy.');
  expect(c.contrasena()).toBe('');
  expect(ref.close).not.toHaveBeenCalled();
});
