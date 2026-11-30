import { TipoGestion } from '../../core/gestion/gestion.models';

/** Paso 1 de la gestión: ¿hubo contacto y con quién? (equivale al "Grupo" de BABEL). */
export type Contacto = 'titular' | 'tercero' | 'no';

const GRUPO: Record<Contacto, 'TITULAR' | 'TERCERO' | 'NO'> = { titular: 'TITULAR', tercero: 'TERCERO', no: 'NO' };

/** Tipo que abre los campos de promesa. */
export const TIPO_PROMESA = 2;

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
