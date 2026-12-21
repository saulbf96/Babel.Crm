/** Calculadora normal: + − × ÷ y %, una operación tras otra (como la de Windows o la del celular). */
export type Operacion = '+' | '−' | '×' | '÷';

export interface EstadoCalculadora {
  /** Número en pantalla, sin comas ("1234.5"). */
  numero: string;
  /** escribe = lo está tecleando; valor = ya es un resultado; espera = falta el segundo número. */
  modo: 'escribe' | 'valor' | 'espera';
  acumulado: number | null;
  operacion: Operacion | null;
  /** Renglón chico de arriba: "10,000 − 2,000 =". */
  cuenta: string;
  error: string;
}

export const CALCULADORA_EN_CERO: EstadoCalculadora = {
  numero: '0',
  modo: 'valor',
  acumulado: null,
  operacion: null,
  cuenta: '',
  error: '',
};

const DIGITOS = 12;

/** Quita el ruido de los decimales (0.1 + 0.2 = 0.3). */
const limpio = (n: number) => Number(n.toPrecision(DIGITOS));

/** "1234.50" → "1,234.50" (respeta lo que se va escribiendo, también el punto final). */
export function conComas(numero: string): string {
  if (numero.includes('e')) return numero;
  const [entero, decimales] = numero.split('.');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimales === undefined ? miles : `${miles}.${decimales}`;
}

function operar(a: number, op: Operacion, b: number): number {
  if (op === '+') return limpio(a + b);
  if (op === '−') return limpio(a - b);
  if (op === '×') return limpio(a * b);
  return limpio(a / b);
}

const ver = (n: number) => conComas(String(n));

/** Aplica una tecla: 0-9 . + − × ÷ % = C (borrar todo) ← (borrar el último). */
export function pulsar(e: EstadoCalculadora, tecla: string): EstadoCalculadora {
  if (tecla === 'C') return CALCULADORA_EN_CERO;

  if (/^[0-9.]$/.test(tecla)) {
    if (e.error) e = CALCULADORA_EN_CERO;
    if (e.modo !== 'escribe') {
      return { ...e, numero: tecla === '.' ? '0.' : tecla, modo: 'escribe', cuenta: e.operacion ? e.cuenta : '' };
    }
    if (tecla === '.' && e.numero.includes('.')) return e;
    if (tecla !== '.' && e.numero.replace('.', '').length >= DIGITOS) return e;
    return { ...e, numero: e.numero === '0' && tecla !== '.' ? tecla : e.numero + tecla };
  }

  if (e.error) return e;
  const actual = Number(e.numero);

  if (tecla === '←') {
    return e.modo === 'escribe' ? { ...e, numero: e.numero.slice(0, -1) || '0' } : e;
  }

  if (tecla === '%') {
    if (e.modo === 'espera') return e;
    // 10,000 − 20 % = 8,000: en suma y resta, el % es del primer número.
    const deQue = e.acumulado !== null && (e.operacion === '+' || e.operacion === '−') ? e.acumulado : 1;
    return { ...e, numero: String(limpio((deQue * actual) / 100)), modo: 'valor' };
  }

  // Aquí solo llegan = y las cuatro operaciones.
  let total = actual;
  let cuenta = e.cuenta;
  if (e.operacion && e.acumulado !== null) {
    if (e.modo === 'espera') {
      if (tecla === '=') return e;
      total = e.acumulado; // cambió de opinión: + y luego −
    } else {
      total = operar(e.acumulado, e.operacion, actual);
      if (!Number.isFinite(total)) return { ...CALCULADORA_EN_CERO, error: 'No se puede dividir entre 0' };
      cuenta = `${ver(e.acumulado)} ${e.operacion} ${ver(actual)} =`;
    }
  }
  if (tecla === '=') return { ...CALCULADORA_EN_CERO, numero: String(total), cuenta };
  return {
    ...e,
    numero: String(total),
    modo: 'espera',
    acumulado: total,
    operacion: tecla as Operacion,
    cuenta: `${ver(total)} ${tecla}`,
  };
}

const DEL_TECLADO: Record<string, string> = {
  Enter: '=',
  '=': '=',
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  '%': '%',
  ',': '.',
  '.': '.',
  Backspace: '←',
  Delete: 'C',
  Escape: 'C',
};

/** Tecla del teclado → tecla de la calculadora (null = no es de la calculadora). */
export function teclaDe(key: string): string | null {
  return /^[0-9]$/.test(key) ? key : (DEL_TECLADO[key] ?? null);
}
