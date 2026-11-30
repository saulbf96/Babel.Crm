import { comentarioAutomatico, nombreBonito, resultadosPara, telefonoBonito, valorDato } from './gestion-reglas';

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
