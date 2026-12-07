import { TipoGestion } from '../../core/gestion/gestion.models';
import { errorRespuestas, nivelesDe, opcionesDe, rutaDe, sinDescuentos, proximas, textoDeQuien, textoNovedades, textoGestionadaHoy, horaDe, textoConflicto, textoEnUso, errorPromesa, pidePromesa, comentarioAutomatico, errorPago, nombreBonito, telefonoBonito, valorDato } from './gestion-reglas';

const o = (idTipoGestion: number, idPadre: number | null, nombre: string, contacto: TipoGestion['contacto'] = 'TITULAR', descuentoMaximo = 0) =>
  ({ idTipoGestion, idPadre, nombre, contacto, regla: descuentoMaximo ? { descuentoMaximo } : null }) as TipoGestion;
const tipos = [
  o(2, null, 'PROMESA DE PAGO'),
  o(30, null, 'TERCERO', 'TERCERO'),
  o(5, null, 'NO CONTESTA', 'NO'),
  o(15, 30, 'RECADO', 'TERCERO'),
  o(50, 15, 'CON FAMILIAR', 'TERCERO'),
  o(60, 2, 'CON DESCUENTO', 'TITULAR', 50),
];

describe('Gestión: reglas de la pantalla única', () => {
  it('cada nivel sale de lo elegido en el anterior, sin límite de niveles', () => {
    const nombres = (contacto: 'si' | 'no' | null, camino: number[]) => nivelesDe(contacto, camino, tipos).map((n) => n.map((t) => t.nombre));
    expect(nombres(null, [])).toEqual([]);
    expect(nombres('no', [])).toEqual([['NO CONTESTA']]);
    expect(nombres('si', [30, 15])).toEqual([['PROMESA DE PAGO', 'TERCERO'], ['RECADO'], ['CON FAMILIAR']]);
    expect(nombres('si', [30, 15, 50])).toHaveLength(3); // la última es final
    expect(rutaDe(tipos[4], tipos).map((t) => t.idTipoGestion)).toEqual([30, 15, 50]);
  });

  it('sin permiso de Negociar no sale el descuento ni el nivel que se queda vacío', () => {
    expect(opcionesDe(null, 'si', sinDescuentos(tipos)).map((t) => t.nombre)).toEqual(['TERCERO']);
  });

  it('preguntas de la opción: obligatorias, dinero y número', () => {
    const c = (tipo: 'TEXTO' | 'DINERO' | 'NUMERO', obligatorio = false) => [{ etiqueta: 'Folio', tipo, obligatorio }];
    expect(errorRespuestas(c('TEXTO', true), { Folio: ' ' })).toBe('Contesta “Folio”.');
    expect(errorRespuestas(c('TEXTO'), {})).toBeNull();
    expect(errorRespuestas(c('DINERO'), { Folio: '10.555' })).toContain('monto');
    expect(errorRespuestas(c('DINERO'), { Folio: '10.5' })).toBeNull();
    expect(errorRespuestas(c('NUMERO'), { Folio: '-3' })).toBeNull();
  });

  it('arma el comentario solo, como BABEL', () => {
    const vacio = { monto: null, fecha: '', lugar: '', razonMora: '' };
    const pago = { monto: 2000, fecha: '2026-12-05', lugar: 'Oxxo', razonMora: '' };
    const r = (nombre: string, contacto: 'TITULAR' | 'TERCERO' | 'NO', accion: 'COMENTARIO' | 'PROMESA' | 'PAGO' = 'COMENTARIO') => ({ nombre, contacto, accion });
    expect(comentarioAutomatico({ ...pago, resultado: r('PARCIAL', 'TITULAR', 'PROMESA'), arriba: ['PROMESA DE PAGO'], razonMora: 'Desempleo' })).toBe(
      'SE CONTACTA CON TITULAR Y PROMETE PAGAR $2,000.00 EL 05/12/2026 EN OXXO. PARCIAL. RAZÓN DE MORA: DESEMPLEO.',
    );
    expect(comentarioAutomatico({ ...pago, resultado: r('PLAN DE PAGOS', 'TERCERO', 'PROMESA'), arriba: ['TERCERO', 'SE RESPONSABILIZA DEL PAGO'], plan: 'Paga $5' })).toBe(
      'SE CONTACTA CON TERCERO, SE RESPONSABILIZA Y PROMETE PAGAR $2,000.00 EL 05/12/2026 EN OXXO. PLAN DE PAGOS: PAGA $5.',
    );
    expect(comentarioAutomatico({ ...pago, resultado: r('REPORTE DE PAGO', 'TITULAR', 'PAGO') })).toBe(
      'SE CONTACTA CON TITULAR Y REPORTA PAGO DE $2,000.00 DEL 05/12/2026 POR OXXO.',
    );
    expect(comentarioAutomatico({ ...vacio, resultado: r('NO CONTESTA', 'NO') })).toBe('SIN CONTACTO: NO CONTESTA.');
    expect(comentarioAutomatico({ ...vacio, resultado: r('FRAUDE', 'TITULAR'), arriba: ['ACLARACIÓN'] })).toBe('SE CONTACTA CON TITULAR: ACLARACIÓN, FRAUDE.');
    expect(comentarioAutomatico({ ...vacio, resultado: r('RECADO', 'TERCERO'), arriba: ['TERCERO'] })).toBe('SE CONTACTA CON TERCERO: RECADO.');
    expect(comentarioAutomatico({ ...vacio, resultado: null })).toBe('');
  });

  it('el pago reportado lleva monto, un día que ya pasó y el medio', () => {
    const e = (monto: number | null, fecha: string, medio: string) => errorPago(monto, fecha, medio, '2026-12-03', '2026-10-02');
    expect(e(null, '2026-12-01', 'SPEI')).toContain('monto');
    expect(e(10.005, '2026-12-01', 'SPEI')).toContain('monto');
    expect(e(10, '2026-12-04', 'SPEI')).toContain('día del pago');
    expect(e(10, '2026-10-01', 'SPEI')).toContain('día del pago');
    expect(e(10, '2026-12-03', '')).toContain('medio');
    expect(e(10, '2026-12-03', 'SPEI')).toBeNull();
  });

  it('muestra vacíos como "—" y formatea por tipo', () => {
    expect(valorDato(null, 'TEXTO')).toBe('—');
    expect(valorDato('4904', 'DECIMAL')).toBe('4,904.00');
    expect(valorDato('2026-11-01', 'FECHA')).toBe('01/11/2026');
    expect(telefonoBonito('5512345678')).toBe('55 1234 5678');
    expect(nombreBonito('PROMESA DE PAGO')).toBe('Promesa de pago');
    expect(nombreBonito('TERCERO > NO LO CONOCE')).toBe('Tercero › No lo conoce');
  });
});

describe('reglas de la promesa por campaña (#7)', () => {
  const reglas = { promesaDiasMaximo: 5, promesaTopeSaldo: true, montoMinimo: 0.5 };

  it('lo que pide promesa lo decide la configuración, no el número del resultado', () => {
    expect(pidePromesa({ accion: 'PROMESA' })).toBe(true);
    expect(pidePromesa({ accion: 'COMENTARIO' })).toBe(false);
    expect(pidePromesa(undefined)).toBe(false);
  });

  it('respeta días máximos y tope de saldo de la campaña', () => {
    expect(errorPromesa(100, '2026-12-03', '2026-12-01', '2026-12-06', reglas, 500)).toBeNull();
    expect(errorPromesa(100, '2026-12-10', '2026-12-01', '2026-12-06', reglas, 500)).toBe('La fecha de pago debe ser de hoy a 5 días.');
    expect(errorPromesa(900, '2026-12-03', '2026-12-01', '2026-12-06', reglas, 500)).toContain('no puede ser mayor al saldo');
    expect(errorPromesa(0.1, '2026-12-03', '2026-12-01', '2026-12-06', reglas, 500)).toContain('mínimo $0.50');
  });

  it('sin tope de saldo deja prometer más del saldo', () => {
    expect(errorPromesa(900, '2026-12-03', '2026-12-01', '2026-12-06', { ...reglas, promesaTopeSaldo: false }, 500)).toBeNull();
  });
});

describe('cuenta en uso y gestiones de otros (01/12/2026)', () => {
  it('toma la hora tal cual la manda el servidor', () => {
    expect(horaDe('2026-12-01T10:05:33.1234567')).toBe('10:05');
    expect(horaDe('2026-12-01 09:07:00')).toBe('09:07');
    expect(horaDe(null)).toBe('');
  });

  it('avisa quién más tiene abierta la cuenta', () => {
    expect(textoEnUso([])).toBe('');
    expect(textoEnUso([{ usuario: 'JPEREZ', desde: '2026-12-01T10:02:00' }])).toBe(
      'JPEREZ (desde las 10:02) tiene abierta esta cuenta. Pónganse de acuerdo para no gestionarla dos veces.',
    );
    expect(textoEnUso([
      { usuario: 'JPEREZ', desde: '2026-12-01T10:02:00' },
      { usuario: 'MLOPEZ', desde: '2026-12-01T10:04:00' },
    ])).toContain('tienen abierta');
  });

  it('franja mientras la tengo abierta: quién la acaba de gestionar, en orden de hora', () => {
    expect(textoNovedades([])).toBe('');
    expect(
      textoNovedades([
        { usuario: 'MLOPEZ', fecha: '2026-12-02T10:07:00', resultado: 'NO CONTESTA' },
        { usuario: 'JPEREZ', fecha: '2026-12-02T10:05:00', resultado: 'PROMESA DE PAGO' },
      ]),
    ).toBe('Acaban de gestionar esta cuenta: JPEREZ a las 10:05 (Promesa de pago); MLOPEZ a las 10:07 (No contesta).');
  });

  it('dice quién la gestionó, a qué hora y qué resultado', () => {
    expect(textoConflicto([])).toBe('');
    expect(textoConflicto([{ usuario: 'JPEREZ', fecha: '2026-12-01T10:05:00', resultado: 'PROMESA DE PAGO' }])).toBe(
      'Mientras tenías abierta esta cuenta la gestionaron: JPEREZ a las 10:05 (Promesa de pago).',
    );
  });
});

describe('ya se gestionó hoy (se permite otra gestión, con aviso)', () => {
  const g = (fechaInicio: string, tipoGestion: string, empleado: string | null) => ({ fechaInicio, tipoGestion, empleado });

  it('sin gestiones de hoy no hay aviso (las de ayer no cuentan)', () => {
    expect(textoGestionadaHoy([], '2026-12-01')).toBe('');
    expect(textoGestionadaHoy([g('2026-11-30T18:00:00', 'NO CONTESTA', 'JPEREZ')], '2026-12-01')).toBe('');
  });

  it('dice cuántas veces y cuál fue la última, con hora y quién', () => {
    const t = textoGestionadaHoy(
      [
        g('2026-12-01T09:10:00', 'NO CONTESTA', 'MLOPEZ'),
        g('2026-12-01T10:05:00', 'PROMESA DE PAGO', 'JPEREZ'),
        g('2026-11-30T18:00:00', 'SIN ACUERDO', 'JPEREZ'),
      ],
      '2026-12-01',
    );
    expect(t).toBe(
      'Esta cuenta ya se gestionó hoy 2 veces. La última a las 10:05 por JPEREZ: Promesa de pago. Puedes gestionarla otra vez si el cliente cambió de opinión.',
    );
  });

  it('una sola vez y sin nombre de quién', () => {
    expect(textoGestionadaHoy([g('2026-12-01T08:00:00', 'NO CONTESTA', null)], '2026-12-01')).toContain('hoy 1 vez. La última a las 08:00: No contesta.');
  });
});

it('próximas llamadas: solo las pendientes que no han pasado', () => {
  const a = (fechaHora: string, estatus = 'PENDIENTE') => ({ fechaHora, estatus });
  const lista = [a('2026-12-03T14:06:00'), a('2026-12-05T10:00:00'), a('2026-12-06T10:00:00', 'CANCELADA')];
  expect(proximas(lista, new Date('2026-12-03T15:00:00'))).toEqual([lista[1]]);
});

it('de quién es el teléfono', () => {
  expect(textoDeQuien(null)).toBe('—');
  expect(textoDeQuien({ pertenece: 'TITULAR' })).toBe('Titular');
  expect(textoDeQuien({ pertenece: 'REFERIDO', nombre: 'LAURA', parentesco: 'Hermano(a)' })).toBe('Referido: LAURA · Hermano(a)');
  expect(textoDeQuien({ pertenece: 'REFERIDO', nombre: null, parentesco: 'Otro' })).toBe('Referido: Otro');
});
