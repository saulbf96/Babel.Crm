import { hora12 } from '../../core/herramientas/receso-programado.service';

/** Días de la semana como los guarda la base (se suman): lunes 1 … domingo 64. */
export const DIAS = [
  { valor: 1, corto: 'Lun', letra: 'L' },
  { valor: 2, corto: 'Mar', letra: 'M' },
  { valor: 4, corto: 'Mié', letra: 'X' },
  { valor: 8, corto: 'Jue', letra: 'J' },
  { valor: 16, corto: 'Vie', letra: 'V' },
  { valor: 32, corto: 'Sáb', letra: 'S' },
  { valor: 64, corto: 'Dom', letra: 'D' },
];

export interface EdicionPrograma {
  id: number | null; // null = nuevo
  idCartera: number;
  /** Su propio nombre (12/12/2026: ya no se elige de Tipos de receso). */
  nombre: string;
  horaInicio: string;
  horaFin: string;
  modo: 'fecha' | 'semana';
  fecha: string;
  dias: number;
  activo: boolean;
  /** true = todos los perfiles, también los que se creen después. */
  todos: boolean;
  perfiles: number[];
}

/** "Todos", "Gestor" o "Gestor, Supervisor". */
export function textoPerfiles(todos: boolean, ids: readonly number[], perfiles: readonly { idPerfil: number; nombre: string }[]): string {
  if (todos) return 'Todos';
  return perfiles.filter((p) => ids.includes(p.idPerfil)).map((p) => p.nombre).join(', ') || 'Nadie';
}

/** "Lunes a viernes", "Todos los días", "Lun, Mié, Vie" o "Solo el 02/12/2026". */
export function textoCuando(fecha: string | null, dias: number | null): string {
  if (fecha) {
    const [a, m, d] = fecha.split('-');
    return `Solo el ${d}/${m}/${a}`;
  }
  if (dias === 127) return 'Todos los días';
  if (dias === 31) return 'Lunes a viernes';
  if (dias === 63) return 'Lunes a sábado';
  return DIAS.filter((d) => (dias ?? 0) & d.valor).map((d) => d.corto).join(', ');
}

export function textoHorario(inicio: string, fin: string): string {
  return `${hora12(inicio)} a ${hora12(fin)}`;
}

function minutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Revisión antes de guardar; '' = todo bien. El servidor lo vuelve a validar. */
export function errorPrograma(e: EdicionPrograma, hoy: string): string {
  if (!e.idCartera) return 'Elige la campaña.';
  if (!e.nombre.trim()) return 'Escribe el nombre del receso.';
  if (e.nombre.trim().length > 50) return 'El nombre del receso puede tener hasta 50 letras.';
  // Si falta a. m. / p. m., el navegador entrega la hora vacía.
  if (!e.horaInicio) return 'Captura completa la hora de inicio (con a. m. o p. m.).';
  if (!e.horaFin) return 'Captura completa la hora de regreso (con a. m. o p. m.).';
  const duracion = minutos(e.horaFin) - minutos(e.horaInicio);
  if (duracion <= 0) return 'La hora de regreso debe ser después de la de inicio. Revisa a. m. y p. m.';
  if (duracion < 10 || duracion > 240) return 'El receso debe durar de 10 minutos a 4 horas.';
  if (e.modo === 'fecha' && !e.fecha) return 'Elige la fecha.';
  if (e.modo === 'fecha' && e.activo && e.fecha < hoy) return 'Esa fecha ya pasó.';
  if (e.modo === 'semana' && !e.dias) return 'Elige al menos un día de la semana.';
  if (!e.todos && !e.perfiles.length) return 'Elige a quién se le activa: al menos un perfil.';
  return '';
}
