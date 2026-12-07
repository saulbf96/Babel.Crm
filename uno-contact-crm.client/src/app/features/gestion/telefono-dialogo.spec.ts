import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { GestionService } from '../../core/gestion/gestion.service';
import { TelefonoDialogo } from './telefono-dialogo';

describe('Ventana de teléfono', () => {
  const close = vi.fn();
  const servicio = { registrarTelefono: vi.fn(), editarTelefono: vi.fn() };
  type S = ReturnType<typeof signal<string | null>>;
  type Ventana = { numero: S; pertenece: S; nombre: S; parentesco: S; nota: S; error: () => string; guardar(): Promise<void> };

  function abrir(telefono: unknown = null) {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { idCuenta: 1, telefono } },
        { provide: GestionService, useValue: servicio },
      ],
    });
    const f = TestBed.createComponent(TelefonoDialogo);
    f.detectChanges();
    return { v: f.componentInstance as unknown as Ventana, f };
  }

  it('agrega un referido; el parentesco es obligatorio', async () => {
    const { v, f } = abrir();
    v.numero.set('55 1234 5678');
    await v.guardar();
    expect(v.error()).toContain('titular o de un referido');
    v.pertenece.set('REFERIDO');
    await v.guardar();
    expect(v.error()).toContain('parentesco');
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Hermano(a)');

    v.parentesco.set('Hermano(a)');
    v.nota.set('Marcar más tarde');
    await v.guardar();
    expect(servicio.registrarTelefono).toHaveBeenCalledWith(1, {
      numero: '5512345678',
      origen: 'GESTOR',
      deQuien: { pertenece: 'REFERIDO', nombre: '', parentesco: 'Hermano(a)', nota: 'Marcar más tarde' },
    });
    expect(close).toHaveBeenCalledWith('5512345678');
  });

  it('si ya está en la cuenta, lo dice y no se cierra', async () => {
    const { v } = abrir();
    servicio.registrarTelefono.mockRejectedValue(
      new HttpErrorResponse({ status: 400, error: { title: 'Ese teléfono ya está en la cuenta.' } }),
    );
    v.numero.set('5512345678');
    v.pertenece.set('TITULAR');
    await v.guardar();
    expect(v.error()).toBe('Ese teléfono ya está en la cuenta.');
    expect(close).not.toHaveBeenCalled();
  });

  it('edita de quién es uno que ya estaba', async () => {
    const { v } = abrir({
      idTelefono: 7,
      numero: '5599990001',
      deQuien: { pertenece: 'REFERIDO', nombre: 'LAURA', parentesco: 'Otro', nota: null },
    });
    expect(v.nombre()).toBe('LAURA');
    v.pertenece.set('TITULAR');
    await v.guardar();
    expect(servicio.editarTelefono).toHaveBeenCalledWith(1, 7, { pertenece: 'TITULAR' });
    expect(close).toHaveBeenCalledWith('5599990001');
  });
});
