import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { DomicilioDialogo } from './domicilio-dialogo';

describe('Ventana de domicilio y correo', () => {
  const close = vi.fn();
  const actualizarDemografico = vi.fn();
  type S = ReturnType<typeof signal<string>>;
  type Ventana = { calle: S; codigoPostal: S; email: S; error: () => string; guardar(): Promise<void> };

  function abrir(domicilio: unknown = null): Ventana {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { idCuenta: 1, domicilio } },
        { provide: HerramientasService, useValue: { actualizarDemografico } },
      ],
    });
    const f = TestBed.createComponent(DomicilioDialogo);
    f.detectChanges();
    return f.componentInstance as unknown as Ventana;
  }

  it('edita exactamente el elegido; un código postal viejo incompleto no estorba', async () => {
    const v = abrir({ idDemografico: 33, calle: 'JUÁREZ 1', colonia: 'CENTRO', codigoPostal: '6000', delegacion: null, estado: 'CDMX', email: null });
    v.email.set(' ana@correo.com ');
    await v.guardar();
    expect(actualizarDemografico).toHaveBeenCalledWith({
      idCuenta: 1,
      idDemografico: 33,
      calle: 'JUÁREZ 1',
      colonia: 'CENTRO',
      codigoPostal: '6000',
      delegacion: '',
      estado: 'CDMX',
      email: 'ana@correo.com',
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('al agregar revisa que no esté vacío, el código postal y el correo', async () => {
    const v = abrir();
    await v.guardar();
    expect(v.error()).toContain('Captura');
    v.codigoPostal.set('123');
    await v.guardar();
    expect(v.error()).toContain('5 dígitos');
    v.codigoPostal.set('06000');
    v.email.set('ana@correo');
    await v.guardar();
    expect(v.error()).toContain('correo');
    expect(actualizarDemografico).not.toHaveBeenCalled();

    v.email.set('');
    await v.guardar();
    expect(actualizarDemografico).toHaveBeenCalledWith(expect.objectContaining({ idDemografico: null, codigoPostal: '06000' }));
  });
});
