import { TipoGestion } from '../../core/gestion/gestion.models';

/** Paso 1 de la gestión: ¿hubo contacto y con quién? (equivale al "Grupo" de BABEL). */
export type Contacto = 'titular' | 'tercero' | 'no';

const GRUPO: Record<Contacto, 'TITULAR' | 'TERCERO' | 'NO'> = { titular: 'TITULAR', tercero: 'TERCERO', no: 'NO' };

/** Tipo que abre los campos de promesa. */
/** ¿El resultado pide capturar la promesa? (#7: lo decide la configuración, ya no el número 2). */
export function pidePromesa(tipo: { accion?: string } | null | undefined): boolean {
  return tipo?.accion === 'PROMESA';
}

/** Error de la promesa según las reglas de la campaña (null = está bien). */
export function errorPromesa(
  monto: number | null,
  fecha: string,
  hoy: string,
  maxFecha: string,
  reglas: { promesaDiasMaximo: number; promesaTopeSaldo: boolean; montoMinimo: number },
  saldo: number | null,
): string | null {
  const m = monto ?? 0;
  if (m < reglas.montoMinimo) return `Captura el monto de la promesa (mínimo $${reglas.montoMinimo.toFixed(2)}).`;
  if (reglas.promesaTopeSaldo && saldo !== null && m > saldo)
    return `En esta campaña la promesa no puede ser mayor al saldo (${dinero(saldo)}).`;
  if (!fecha || fecha < hoy || fecha > maxFecha)
    return `La fecha de pago debe ser de hoy a ${reglas.promesaDiasMaximo} día${reglas.promesaDiasMaximo === 1 ? '' : 's'}.`;
  return null;
}

/**
 * Resultados ("¿Qué pasó?") del grupo elegido, en su orden. Vienen de la base (cat.TipoGestion.Contacto/Orden,
 * script 37); después serán por campaña (tipificaciones con el personal).
 */
export function resultadosPara(contacto: Contacto | null, tipos: TipoGestion[]): TipoGestion[] {
  if (!contacto) return [];
  return tipos
    .filter((t) => t.contacto === GRUPO[contacto])
    .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999));
}

export interface DatosComentario {
  contacto: Contacto | null;
  resultado: string | null;
  esPromesa: boolean;
  monto: number | null;
  fecha: string; // yyyy-MM-dd
  lugar: string;
  razonMora: string;
}

const TEXTO_CONTACTO: Record<Contacto, string> = {
  titular: 'SE CONTACTA CON TITULAR',
  tercero: 'SE CONTACTA CON TERCERO',
  no: 'SIN CONTACTO',
};

/** Comentario que se arma solo (como BABEL en la promesa); el gestor lo puede corregir. */
export function comentarioAutomatico(d: DatosComentario): string {
  if (!d.contacto || !d.resultado) return '';
  if (!d.esPromesa) return `${TEXTO_CONTACTO[d.contacto]}: ${d.resultado}.`;
  const partes = ['SE CONTACTA CON TITULAR Y PROMETE PAGAR'];
  if (d.monto && d.monto > 0) partes.push(dinero(d.monto));
  if (d.fecha) partes.push(`EL ${fechaCorta(d.fecha)}`);
  if (d.lugar) partes.push(`EN ${d.lugar.toUpperCase()}`);
  let texto = partes.join(' ') + '.';
  if (d.razonMora) texto += ` RAZÓN DE MORA: ${d.razonMora.toUpperCase()}.`;
  return texto;
}

export function dinero(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** yyyy-MM-dd → dd/MM/yyyy */
export function fechaCorta(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

/** yyyy-MM-dd en hora local, para los <input type="date">. */
export function fechaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mmss(segundos: number): string {
  return `${String(Math.floor(segundos / 60)).padStart(2, '0')}:${String(segundos % 60).padStart(2, '0')}`;
}

/** Valor de un dato de la campaña ya formateado según su tipo; null/vacío = "—". */
export function valorDato(valor: string | null, tipo: string): string {
  if (valor === null || valor.trim() === '') return '—';
  if (tipo === 'DECIMAL') {
    const n = Number(valor);
    return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : valor;
  }
  if (tipo === 'ENTERO') {
    const n = Number(valor);
    return Number.isFinite(n) ? n.toLocaleString('en-US') : valor;
  }
  if (tipo === 'FECHA') return fechaCorta(valor);
  return valor;
}

/** Teléfono para mostrar: 55 1234 5678 (10 dígitos); otros tal cual. */
export function telefonoBonito(numero: string): string {
  const d = numero.replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : numero;
}

/** "PROMESA DE PAGO" → "Promesa de pago" (los catálogos vienen en mayúsculas; en pantalla se leen mejor así). */
export function nombreBonito(texto: string | null | undefined): string {
  if (!texto) return '';
  const t = texto.trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
