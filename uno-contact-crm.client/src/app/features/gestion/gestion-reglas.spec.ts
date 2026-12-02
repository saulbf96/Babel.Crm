import { textoNovedades, textoGestionadaHoy, horaDe, textoConflicto, textoEnUso, errorPromesa, pidePromesa, comentarioAutomatico, nombreBonito, resultadosPara, telefonoBonito, valorDato } from './gestion-reglas';

const tipos = [
  { idTipoGestion: 1, nombre: 'CONTACTO CON TITULAR', contacto: 'TITULAR' as const, orden: 4 },
  { idTipoGestion: 2, nombre: 'PROMESA DE PAGO', contacto: 'TITULAR' as const, orden: 1 },
  { idTipoGestion: 4, nombre: 'RELLAMADA', contacto: 'TERCERO' as const, orden: 2 },
  { idTipoGestion: 5, nombre: 'NO CONTESTA', contacto: 'NO' as const, orden: 2 },
  { idTipoGestion: 12, nombre: 'CONTESTAN Y CUELGAN', contacto: 'NO' as const, orden: 1 },
];

describe('Gestión: reglas de la pantalla única', () => {
  it('ofrece solo los resultados que corresponden al contacto', () => {
    expect(resultadosPara(null, tipos)).toEqual([]);
    expect(resultadosPara('titular', tipos).map((t) => t.nombre)[0]).toBe('PROMESA DE PAGO');
    expect(resultadosPara('no', tipos).map((t) => t.nombre)).toEqual(['CONTESTAN Y CUELGAN', 'NO CONTESTA']);
  });

  it('arma el comentario solo, como BABEL', () => {
    expect(
      comentarioAutomatico({ contacto: 'titular', resultado: 'PROMESA DE PAGO', esPromesa: true, monto: 2000, fecha: '2026-12-05', lugar: 'Oxxo', razonMora: 'Desempleo' }),
    ).toBe('SE CONTACTA CON TITULAR Y PROMETE PAGAR $2,000.00 EL 05/12/2026 EN OXXO. RAZÓN DE MORA: DESEMPLEO.');
    expect(comentarioAutomatico({ contacto: 'no', resultado: 'NO CONTESTA', esPromesa: false, monto: null, fecha: '', lugar: '', razonMora: '' })).toBe(
      'SIN CONTACTO: NO CONTESTA.',
    );
  });

  it('muestra vacíos como "—" y formatea por tipo', () => {
    expect(valorDato(null, 'TEXTO')).toBe('—');
    expect(valorDato('4904', 'DECIMAL')).toBe('4,904.00');
    expect(valorDato('2026-11-01', 'FECHA')).toBe('01/11/2026');
    expect(telefonoBonito('5512345678')).toBe('55 1234 5678');
    expect(nombreBonito('PROMESA DE PAGO')).toBe('Promesa de pago');
    expect(nombreBonito('NÚMERO EQUIVOCADO')).toBe('Número equivocado');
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

