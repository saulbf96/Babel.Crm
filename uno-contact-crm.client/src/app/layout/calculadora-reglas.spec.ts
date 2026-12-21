import { CALCULADORA_EN_CERO, conComas, pulsar, teclaDe } from './calculadora-reglas';

const hacer = (teclas: string) => teclas.split(' ').reduce(pulsar, CALCULADORA_EN_CERO);
const numero = (teclas: string) => hacer(teclas).numero;

describe('Calculadora', () => {
  it('suma, resta, multiplica y divide', () => {
    expect(numero('1 2 + 3 =')).toBe('15');
    expect(numero('5 − 8 =')).toBe('-3');
    expect(numero('1 . 5 × 4 =')).toBe('6');
    expect(numero('9 ÷ 4 =')).toBe('2.25');
    expect(numero('. 1 + . 2 =')).toBe('0.3');
  });

  it('encadena operaciones y deja cambiar de operación', () => {
    expect(numero('2 + 3 × 4 =')).toBe('20');
    expect(numero('9 + − 4 =')).toBe('5');
  });

  it('el % en suma y resta es del primer número', () => {
    expect(numero('1 0 0 0 0 − 2 0 % =')).toBe('8000');
    expect(numero('1 0 0 0 0 × 2 0 % =')).toBe('2000');
    expect(numero('5 0 %')).toBe('0.5');
  });

  it('después de = un número empieza otra cuenta y una operación sigue con el resultado', () => {
    expect(numero('2 + 3 = 7')).toBe('7');
    expect(numero('2 + 3 = × 2 =')).toBe('10');
  });

  it('dividir entre 0 avisa y se puede seguir', () => {
    expect(hacer('8 ÷ 0 =').error).toContain('dividir');
    expect(numero('8 ÷ 0 = 4 + 1 =')).toBe('5');
  });

  it('borra el último número o todo', () => {
    expect(numero('1 2 3 ←')).toBe('12');
    expect(numero('1 ←')).toBe('0');
    expect(hacer('1 + 2 C')).toEqual(CALCULADORA_EN_CERO);
  });

  it('pone comas y entiende el teclado', () => {
    expect(conComas('1234567.50')).toBe('1,234,567.50');
    expect(conComas('-1234')).toBe('-1,234');
    expect(['7', 'Enter', '*', ',', 'Escape', 'a', 'Tab'].map(teclaDe)).toEqual(['7', '=', '×', '.', 'C', null, null]);
  });
});
