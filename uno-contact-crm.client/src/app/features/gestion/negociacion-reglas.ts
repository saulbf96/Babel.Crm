import { ReglaPromesa } from '../../core/gestion/gestion.models';
import { PagoNegociacion } from '../../core/herramientas/herramientas.models';
import { dinero, fechaCorta, fechaLocal } from './gestion-reglas';

export type Frecuencia = 'UN SOLO PAGO' | 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';

export const FRECUENCIAS: { valor: Frecuencia; texto: string }[] = [
  { valor: 'UN SOLO PAGO', texto: 'Un solo pago' },
  { valor: 'SEMANAL', texto: 'Cada semana' },
  { valor: 'QUINCENAL', texto: 'Cada quincena' },
  { valor: 'MENSUAL', texto: 'Cada mes' },
];

export const PAGOS_MAXIMOS = 60;

/** Con esta empieza una promesa nueva en Configuración: un pago, el monto que diga el cliente. */
export const REGLA_INICIAL: ReglaPromesa = {
  calculo: 'LIBRE',
  inicial: 'NO',
  pagosMinimo: 1,
  pagosMaximo: 1,
  frecuencias: [],
  descuentoMaximo: 0,
  lugarPago: 'OPCIONAL',
  razonMora: 'OBLIGATORIO',
  fuenteIngreso: 'OPCIONAL',
};

/** Para hacer cuentas sin una opción elegida: todo permitido. */
export const REGLA_ABIERTA: ReglaPromesa = {
  ...REGLA_INICIAL,
  calculo: 'SALDO',
  inicial: 'OPCIONAL',
  pagosMaximo: PAGOS_MAXIMOS,
  frecuencias: ['SEMANAL', 'QUINCENAL', 'MENSUAL'],
  descuentoMaximo: 99.99,
};

/**
 * Cómo se captura la promesa según su regla:
 * UNICO = un pago, el gestor escribe cuánto · SALDO = un pago por todo lo que debe ·
 * FIJOS = varios pagos iguales que escribe el gestor · NEGOCIAR = varios pagos o descuento que salen del saldo (ventana).
 */
export type Captura = 'UNICO' | 'SALDO' | 'FIJOS' | 'NEGOCIAR';
export function capturaDe(r: ReglaPromesa | null | undefined): Captura | null {
  if (!r) return null;
  const varios = r.pagosMaximo > 1 || r.inicial !== 'NO';
  if (r.calculo === 'LIBRE') return varios ? 'FIJOS' : 'UNICO';
  return varios || r.descuentoMaximo > 0 ? 'NEGOCIAR' : 'SALDO';
}

/** "Cada cuándo paga" que permite la regla. */
export function frecuenciasDe(r: ReglaPromesa): typeof FRECUENCIAS {
  const unSoloPago = r.pagosMinimo === 1 && r.inicial !== 'OBLIGATORIO';
  return FRECUENCIAS.filter((f) => (f.valor === 'UN SOLO PAGO' ? unSoloPago : r.frecuencias.includes(f.valor)));
}

function errorPagos(n: number, r: ReglaPromesa): string {
  if (Number.isInteger(n) && n >= r.pagosMinimo && n <= r.pagosMaximo) return '';
  return r.pagosMinimo === r.pagosMaximo ? `Deben ser ${r.pagosMaximo} pagos.` : `Escribe cuántos pagos: de ${r.pagosMinimo} a ${r.pagosMaximo}.`;
}

/** Día de la semana: 1 = lunes … 7 = domingo. */
export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((texto, i) => ({
  valor: i + 1,
  texto,
}));
/** En la quincena, día 0 = 15 y último de cada mes; 1 a 7 = ese día, cada 2 semanas. */
export const QUINCE_Y_ULTIMO = 0;

export interface DatosPlan {
  saldo: number | null;
  descuento: number | null;
  frecuencia: Frecuencia;
  numeroPagos: number | null;
  /** Qué día paga: de la semana (1-7), 15 y último (0) o del mes (1-31), según la frecuencia. */
  dia: number;
  /** yyyy-MM-dd del primer pago (o del pago inicial, si hay). */
  primerPago: string;
  inicial: number | null;
}

/** Lo que acordó el gestor con el cliente; se guarda junto con la promesa (= el primer pago). */
export interface Plan {
  saldo: number;
  descuento: number;
  final: number;
  frecuencia: Frecuencia;
  dia: number;
  pagos: PagoNegociacion[];
}

const aFecha = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};
const diaSemana = (f: Date) => f.getDay() || 7;

/** "2026-12-09" → "mié" */
export function diaCorto(iso: string): string {
  return esFecha(iso) ? DIAS_SEMANA[diaSemana(aFecha(iso)) - 1].texto.slice(0, 3).toLowerCase() : '';
}

const esFecha = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);

/** Día con el que empieza cada frecuencia: el de hoy; en la quincena, 15 y último (lo normal en nómina). */
export function diaInicial(frecuencia: Frecuencia, hoy: string): number {
  if (frecuencia === 'QUINCENAL') return QUINCE_Y_ULTIMO;
  return frecuencia === 'SEMANAL' ? diaSemana(aFecha(hoy)) : aFecha(hoy).getDate();
}

function tocaPago(f: Date, frecuencia: Frecuencia, dia: number): boolean {
  const ultimo = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
  if (frecuencia === 'MENSUAL') return f.getDate() === Math.min(dia, ultimo); // día 31 en febrero = el último
  if (frecuencia === 'QUINCENAL' && dia === QUINCE_Y_ULTIMO) return f.getDate() === 15 || f.getDate() === ultimo;
  return diaSemana(f) === dia;
}

/** El siguiente día de pago después de `desde` (o ese mismo, con incluir). */
export function siguientePago(desde: string, frecuencia: Frecuencia, dia: number, incluir = false): string {
  const f = aFecha(desde);
  if (!incluir) {
    const cada2Semanas = frecuencia === 'QUINCENAL' && dia !== QUINCE_Y_ULTIMO && tocaPago(f, frecuencia, dia);
    f.setDate(f.getDate() + (cada2Semanas ? 14 : 1));
  }
  while (!tocaPago(f, frecuencia, dia)) f.setDate(f.getDate() + 1); // a lo más un mes
  return fechaLocal(f);
}

/** Calcula el plan en centavos; el último pago absorbe la diferencia. Regresa el texto del error si algo no se puede. */
export function calcularPlan(d: DatosPlan, regla: ReglaPromesa = REGLA_ABIERTA): Plan | string {
  if (!d.saldo || d.saldo <= 0) return 'Escribe cuánto debe el cliente.';
  const descuento = d.descuento ?? 0;
  if (descuento < 0 || descuento >= 100) return 'El descuento debe ser de 0 a menos de 100 %.';
  if (descuento > regla.descuentoMaximo) return `El descuento máximo es de ${regla.descuentoMaximo} %.`;
  // La base guarda el descuento con 2 decimales.
  if (Number(descuento.toFixed(2)) !== descuento) return 'El descuento puede llevar hasta 2 decimales.';
  const unico = d.frecuencia === 'UN SOLO PAGO';
  const n = unico ? 1 : (d.numeroPagos ?? 0);
  const malPagos = errorPagos(n, regla);
  if (malPagos) return malPagos;
  if (!esFecha(d.primerPago)) return 'Elige la fecha del primer pago.';

  const saldo = Math.round(d.saldo * 100) / 100;
  const final = Math.round((Math.round(saldo * 100) * (100 - descuento)) / 100);
  const inicial = unico ? 0 : Math.round((d.inicial ?? 0) * 100);
  if (inicial < 0) return 'El pago inicial no es válido.';
  if (!inicial && regla.inicial === 'OBLIGATORIO') return 'Escribe el pago inicial.';
  if (inicial > 0 && inicial >= final) return `El pago inicial debe ser menor a ${dinero(final / 100)}.`;

  const resto = final - inicial;
  const cada = Math.round(resto / n);
  const ultimo = resto - cada * (n - 1);
  if (cada < 1 || ultimo < 1) return 'Son demasiados pagos para ese monto.';

  const pagos: PagoNegociacion[] = [];
  if (inicial) pagos.push({ numero: 0, fecha: d.primerPago, monto: inicial / 100 });
  let fecha = d.primerPago;
  for (let i = 1; i <= n; i++) {
    if (pagos.length) fecha = siguientePago(fecha, d.frecuencia, d.dia);
    pagos.push({ numero: i, fecha, monto: (i === n ? ultimo : cada) / 100 });
  }
  return { saldo, descuento, final: final / 100, frecuencia: d.frecuencia, dia: d.dia, pagos };
}

export interface DatosPagosFijos {
  /** Lo que da primero, si la regla lo pide. */
  inicial: number | null;
  /** Monto de cada pago. */
  monto: number | null;
  numeroPagos: number | null;
  frecuencia: Frecuencia;
  /** yyyy-MM-dd del pago inicial o, si no hay, del primero. */
  primerPago: string;
  saldo: number | null;
}

const centavos = (n: number | null) => {
  const c = Math.round((n ?? 0) * 100);
  return n && c > 0 && Math.abs(n * 100 - c) < 1e-6 ? c : 0;
};

/** Todos los pagos son iguales y la suma es la que salga (no se reparte el saldo). */
export function calcularPagosFijos(d: DatosPagosFijos, regla: ReglaPromesa): Plan | string {
  const conInicial = regla.inicial === 'OBLIGATORIO' || (regla.inicial === 'OPCIONAL' && !!d.inicial);
  const inicial = conInicial ? centavos(d.inicial) : 0;
  const monto = centavos(d.monto);
  const n = d.numeroPagos ?? 0;
  if (conInicial && !inicial) return 'Escribe el pago inicial.';
  if (!esFecha(d.primerPago)) return conInicial ? 'Elige la fecha del pago inicial.' : 'Elige la fecha del primer pago.';
  if (!monto) return 'Escribe el monto de cada pago.';
  const malPagos = errorPagos(n, regla);
  if (malPagos) return malPagos;

  const dia = diaInicial(d.frecuencia, d.primerPago);
  const pagos: PagoNegociacion[] = conInicial ? [{ numero: 0, fecha: d.primerPago, monto: inicial / 100 }] : [];
  let fecha = d.primerPago;
  for (let i = 1; i <= n; i++) {
    if (pagos.length) fecha = siguientePago(fecha, d.frecuencia, dia);
    pagos.push({ numero: i, fecha, monto: monto / 100 });
  }
  const final = (inicial + monto * n) / 100;
  return { saldo: d.saldo && d.saldo > 0 ? d.saldo : final, descuento: 0, final, frecuencia: d.frecuencia, dia, pagos };
}

/** Lo que el gestor cambió a mano en el calendario, por número de pago. */
export type Cambios<T> = Readonly<Record<number, T>>;

/** Renglón del calendario; monto null = lo está escribiendo. */
export interface RenglonPago {
  numero: number;
  fecha: string;
  monto: number | null;
}

/**
 * Pone los cambios del gestor en el calendario. El ÚLTIMO pago nunca se escribe: es lo que falta para que
 * la suma dé exactamente lo negociado.
 */
export function aplicarCambios(
  plan: Plan,
  montos: Cambios<number | null>,
  fechas: Cambios<string>,
): { pagos: RenglonPago[]; error: string } {
  const pagos: RenglonPago[] = plan.pagos.map((p) => ({
    numero: p.numero,
    fecha: fechas[p.numero] ?? p.fecha,
    monto: p.numero in montos ? montos[p.numero] : p.monto,
  }));
  const ultimo = pagos[pagos.length - 1];
  const anteriores = pagos.slice(0, -1);
  const centavos = anteriores.reduce((s, p) => s + Math.round((p.monto ?? 0) * 100), 0);
  ultimo.monto = (Math.round(plan.final * 100) - centavos) / 100;

  const nombre = (p: RenglonPago) => (p.numero === 0 ? 'pago inicial' : `pago ${p.numero}`);
  const sinMonto = anteriores.find((p) => !p.monto || p.monto < 0.01 || Math.abs(p.monto * 100 - Math.round(p.monto * 100)) > 1e-6);
  const sinFecha = pagos.find((p) => !esFecha(p.fecha));
  const desordenado = pagos.find((p, i) => i > 0 && p.fecha <= pagos[i - 1].fecha);
  let error = '';
  if (sinMonto) error = `Escribe una cantidad válida en el ${nombre(sinMonto)}.`;
  else if (ultimo.monto < 0.01) error = `Los pagos ya suman ${dinero(centavos / 100)} y la negociación es de ${dinero(plan.final)}. Baja alguna cantidad.`;
  else if (sinFecha) error = `Elige la fecha del ${nombre(sinFecha)}.`;
  else if (desordenado) error = `La fecha del ${nombre(desordenado)} debe ser después de la anterior.`;
  return { pagos, error };
}

/** "20 % de descuento: paga $8,000.00 de $10,000.00 en 4 pagos, del 03/12/2026 al 03/03/2027" */
export function textoPlan(p: Plan): string {
  const cuanto =
    p.descuento > 0 ? `${p.descuento} % de descuento: paga ${dinero(p.final)} de ${dinero(p.saldo)}` : `Paga ${dinero(p.final)}`;
  if (p.pagos.length === 1) return `${cuanto} en un solo pago el ${fechaCorta(p.pagos[0].fecha)}`;
  return `${cuanto} en ${p.pagos.length} pagos, del ${fechaCorta(p.pagos[0].fecha)} al ${fechaCorta(p.pagos[p.pagos.length - 1].fecha)}`;
}
