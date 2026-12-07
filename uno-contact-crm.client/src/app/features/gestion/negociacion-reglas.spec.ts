import { DatosPlan, Frecuencia, Plan, REGLA_ABIERTA, REGLA_INICIAL, aplicarCambios, calcularPagosFijos, calcularPlan, capturaDe, diaCorto, diaInicial, frecuenciasDe, siguientePago, textoPlan } from './negociacion-reglas';

const base: DatosPlan = { saldo: 10_000, descuento: 20, frecuencia: 'MENSUAL', numeroPagos: 3, dia: 3, primerPago: '2026-12-03', inicial: null };
const plan = (d: Partial<DatosPlan>) => calcularPlan({ ...base, ...d }) as Plan;

describe('Negociación', () => {
  it('reparte el monto con descuento y el último pago ajusta los centavos', () => {
    const p = plan({});
    expect(p.final).toBe(8000);
    expect(p.pagos.map((x) => x.monto)).toEqual([2666.67, 2666.67, 2666.66]);
    expect(p.pagos.map((x) => x.fecha)).toEqual(['2026-12-03', '2027-01-03', '2027-02-03']);
  });

  it('con pago inicial, los demás empiezan un periodo después', () => {
    expect(plan({ inicial: 2000 }).pagos).toEqual([
      { numero: 0, fecha: '2026-12-03', monto: 2000 },
      { numero: 1, fecha: '2027-01-03', monto: 2000 },
      { numero: 2, fecha: '2027-02-03', monto: 2000 },
      { numero: 3, fecha: '2027-03-03', monto: 2000 },
    ]);
  });

  it('la suma siempre es exacta', () => {
    for (const n of [1, 3, 7, 11, 60])
      for (const saldo of [999.99, 11_428.37, 67_684.01]) {
        const p = plan({ saldo, descuento: 33.33, numeroPagos: n, frecuencia: 'QUINCENAL', dia: 0 });
        expect(p.pagos.reduce((s, x) => s + Math.round(x.monto * 100), 0)).toBe(Math.round(p.final * 100));
      }
  });

  it('un solo pago ignora número de pagos y pago inicial', () => {
    expect(plan({ frecuencia: 'UN SOLO PAGO', numeroPagos: 9, inicial: 500 }).pagos).toEqual([
      { numero: 1, fecha: '2026-12-03', monto: 8000 },
    ]);
  });

  // 03/12/2026 es jueves.
  const fechas = (frecuencia: Frecuencia, dia: number, primerPago = siguientePago('2026-12-03', frecuencia, dia, true), inicial: number | null = null) =>
    plan({ frecuencia, dia, primerPago, inicial }).pagos.map((p) => p.fecha);

  it('cada semana, el día que le pagan', () => {
    expect(fechas('SEMANAL', 3)).toEqual(['2026-12-09', '2026-12-16', '2026-12-23']); // miércoles
    expect(fechas('SEMANAL', 6)).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']); // sábado
    expect(fechas('SEMANAL', 4)[0]).toBe('2026-12-03'); // hoy mismo
  });

  it('quincena: 15 y último, o un día cada 2 semanas', () => {
    expect(fechas('QUINCENAL', 0)).toEqual(['2026-12-15', '2026-12-31', '2027-01-15']);
    expect(fechas('QUINCENAL', 5)).toEqual(['2026-12-04', '2026-12-18', '2027-01-01']); // viernes
  });

  it('cada mes en su día; si el mes no lo tiene, el último', () => {
    expect(fechas('MENSUAL', 10)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    expect(fechas('MENSUAL', 31)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });

  it('con pago inicial hoy, los demás caen en su día', () => {
    expect(fechas('SEMANAL', 3, '2026-12-03', 2000)).toEqual(['2026-12-03', '2026-12-09', '2026-12-16', '2026-12-23']);
  });

  it('propone el día de hoy; en la quincena, 15 y último', () => {
    expect([diaInicial('SEMANAL', '2026-12-03'), diaInicial('QUINCENAL', '2026-12-03'), diaInicial('MENSUAL', '2026-12-03')]).toEqual([4, 0, 3]);
    expect(diaCorto('2026-12-09')).toBe('mié');
  });

  describe('cambios a mano en el calendario', () => {
    it('el último pago se ajusta para dar exactamente lo negociado', () => {
      const r = aplicarCambios(plan({}), { 1: 1000.5, 2: 3000 }, { 2: '2027-01-20' });
      expect(r.error).toBe('');
      expect(r.pagos.map((p) => p.monto)).toEqual([1000.5, 3000, 3999.5]);
      expect(r.pagos[1].fecha).toBe('2027-01-20');
    });

    it('aunque se intente, el último no se puede cambiar', () => {
      expect(aplicarCambios(plan({}), { 3: 1 }, {}).pagos[2].monto).toBe(2666.66);
    });

    it('avisa si se pasa, si falta un dato o si las fechas no van en orden, sin quitar los renglones', () => {
      const error = (m: Record<number, number | null>, f: Record<number, string> = {}) => {
        const r = aplicarCambios(plan({}), m, f);
        expect(r.pagos).toHaveLength(3);
        return r.error;
      };
      expect(error({ 1: 8000 })).toContain('Baja alguna cantidad');
      expect(error({ 1: null })).toContain('pago 1');
      expect(error({ 2: -5 })).toContain('pago 2');
      expect(error({ 1: 10.555 })).toContain('pago 1');
      expect(error({}, { 2: '' })).toContain('fecha del pago 2');
      expect(error({}, { 2: '2026-12-01' })).toContain('después de la anterior');
    });
  });

  it('sin tope de descuento, pero nada imposible', () => {
    expect(plan({ descuento: 90 }).final).toBe(1000);
    for (const malo of [
      { saldo: null },
      { descuento: 100 },
      { descuento: -1 },
      { descuento: 10.555 },
      { numeroPagos: 0 },
      { numeroPagos: 61 },
      { inicial: 8000 },
      { primerPago: '' },
    ])
      expect(typeof calcularPlan({ ...base, ...malo })).toBe('string');
  });

  it('la regla de la opción decide cómo se captura y qué se permite', () => {
    expect(capturaDe(null)).toBeNull();
    expect(capturaDe(REGLA_INICIAL)).toBe('UNICO');
    expect(capturaDe({ ...REGLA_INICIAL, pagosMaximo: 3 })).toBe('FIJOS');
    expect(capturaDe({ ...REGLA_INICIAL, calculo: 'SALDO' })).toBe('SALDO');
    expect(capturaDe({ ...REGLA_INICIAL, calculo: 'SALDO', descuentoMaximo: 10 })).toBe('NEGOCIAR');

    const diez = { ...REGLA_ABIERTA, descuentoMaximo: 10, pagosMinimo: 2, pagosMaximo: 3, frecuencias: ['MENSUAL' as const], inicial: 'OBLIGATORIO' as const };
    expect(frecuenciasDe(diez).map((f) => f.valor)).toEqual(['MENSUAL']);
    expect(frecuenciasDe(REGLA_ABIERTA)).toHaveLength(4);
    expect(calcularPlan(base, diez)).toContain('máximo es de 10 %');
    expect(calcularPlan({ ...base, descuento: 10, numeroPagos: 4 }, diez)).toContain('de 2 a 3');
    expect(calcularPlan({ ...base, descuento: 10 }, diez)).toContain('pago inicial');
    expect((calcularPlan({ ...base, descuento: 10, inicial: 1000 }, diez) as Plan).final).toBe(9000);
  });

  it('pagos fijos: el inicial opcional puede ir vacío', () => {
    const regla = { ...REGLA_ABIERTA, calculo: 'LIBRE' as const };
    const d = { inicial: null, monto: 50, numeroPagos: 2, frecuencia: 'MENSUAL' as const, primerPago: '2026-12-03', saldo: 500 };
    expect((calcularPagosFijos(d, regla) as Plan).pagos.map((p) => p.numero)).toEqual([1, 2]);
    expect((calcularPagosFijos({ ...d, inicial: 10 }, regla) as Plan).final).toBe(110);
    expect((calcularPagosFijos({ ...d, inicial: 10 }, { ...regla, inicial: 'NO' }) as Plan).final).toBe(100);
    expect(calcularPagosFijos(d, { ...regla, inicial: 'OBLIGATORIO' })).toContain('pago inicial');
  });

  it('se lee completo en una línea', () => {
    expect(textoPlan(plan({ inicial: 2000 }))).toBe(
      '20 % de descuento: paga $8,000.00 de $10,000.00 en 4 pagos, del 03/12/2026 al 03/03/2027',
    );
  });
});
