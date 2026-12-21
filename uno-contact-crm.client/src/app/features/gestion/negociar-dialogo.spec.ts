import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Plan, REGLA_ABIERTA } from './negociacion-reglas';
import { NegociarDialogo } from './negociar-dialogo';

describe('Ventana Negociar', () => {
  const close = vi.fn();
  async function abrir(plan: Plan | null = null, regla = REGLA_ABIERTA) {
    close.mockClear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            numeroCuenta: '1',
            cliente: 'ANA',
            saldo: 10_000,
            hoy: '2026-12-03',
            maxPromesa: '2027-01-02',
            reglas: { promesaDiasMaximo: 30, promesaTopeSaldo: false, montoMinimo: 0.5, promesasActivasMaximo: 1 },
            regla,
            impedimento: '',
            plan,
          },
        },
      ],
    });
    const f = TestBed.createComponent(NegociarDialogo);
    const el = f.nativeElement as HTMLElement;
    const listo = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    await listo();
    const campo = (s: string) => el.querySelector<HTMLInputElement>(s)!;
    return {
      el,
      campo,
      async escribir(s: string, valor: string) {
        campo(s).value = valor;
        campo(s).dispatchEvent(new Event('input'));
        await listo();
      },
      async elegir(s: string, texto: string) {
        const lista = el.querySelector<HTMLSelectElement>(s)!;
        lista.selectedIndex = [...lista.options].findIndex((o) => o.text.trim().startsWith(texto));
        lista.dispatchEvent(new Event('change'));
        await listo();
      },
      fechas: () => [...el.querySelectorAll<HTMLInputElement>('td input[type=date]')].map((i) => i.value),
      usar(): Plan | undefined {
        el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
        return close.mock.calls[0]?.[0];
      },
    };
  }

  it('elige miércoles, cambia una cantidad y una fecha, y al volver a abrir sigue igual', async () => {
    const v = await abrir();
    await v.escribir('[name=descuento]', '20');
    await v.elegir('[name=frecuencia]', 'Cada semana');
    await v.elegir('[name=dia]', 'Miércoles');
    await v.escribir('[name=pagos]', '3');
    expect(v.fechas()).toEqual(['2026-12-09', '2026-12-16', '2026-12-23']);

    await v.escribir('[aria-label="Cantidad del pago 1"]', '1000');
    await v.escribir('[aria-label="Fecha del pago 2"]', '2026-12-18');
    const plan = v.usar()!;
    expect(plan.pagos).toEqual([
      { numero: 1, fecha: '2026-12-09', monto: 1000 },
      { numero: 2, fecha: '2026-12-18', monto: 2666.67 },
      { numero: 3, fecha: '2026-12-23', monto: 4333.33 },
    ]);

    const otra = await abrir(plan);
    expect(otra.usar()).toEqual(plan);
  }, 15_000);

  it('si las cantidades se pasan, no deja usarla y se puede deshacer', async () => {
    const v = await abrir();
    await v.escribir('[name=pagos]', '2');
    await v.escribir('[aria-label="Cantidad del pago 1"]', '10000');
    expect(v.el.querySelector('.error')?.textContent).toContain('Baja alguna cantidad');
    expect(v.usar()).toBeUndefined();
    v.el.querySelector<HTMLButtonElement>('.pie button')!.click();
    await v.escribir('[name=descuento]', '0');
    expect(v.usar()!.pagos.map((p) => p.monto)).toEqual([5000, 5000]);
  });

  it('solo ofrece lo que permite la opción elegida', async () => {
    const v = await abrir(null, { ...REGLA_ABIERTA, descuentoMaximo: 0, inicial: 'NO', pagosMinimo: 2, pagosMaximo: 4, frecuencias: ['SEMANAL'] });
    expect(v.campo('[name=descuento]')).toBeNull();
    expect(v.campo('[name=inicial]')).toBeNull();
    expect([...v.el.querySelectorAll('[name=frecuencia] option')].map((x) => x.textContent!.trim())).toEqual(['Cada semana']);
    await v.escribir('[name=pagos]', '5');
    expect(v.el.querySelector('.error')?.textContent).toContain('de 2 a 4');
    await v.escribir('[name=pagos]', '2');
    expect(v.usar()).toMatchObject({ frecuencia: 'SEMANAL', final: 10_000 });
  });

  it('cambiar la fecha del primer pago en el calendario recorre los demás', async () => {
    const v = await abrir();
    await v.escribir('[name=pagos]', '2');
    await v.elegir('[name=frecuencia]', 'Cada quincena');
    expect(v.fechas()).toEqual(['2026-12-15', '2026-12-31']);
    await v.escribir('[aria-label="Fecha del pago 1"]', '2026-12-31');
    expect(v.fechas()).toEqual(['2026-12-31', '2027-01-15']);
    expect(v.campo('[name=primero]').value).toBe('2026-12-31');
  });
});
