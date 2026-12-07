import { CampoGestion, DeQuienTelefono, TipoGestion } from '../../core/gestion/gestion.models';

/** Nivel 1 del árbol: ¿tuviste contacto? (con quién lo dice el resultado). */
export type Contacto = 'si' | 'no';

/** Días hacia atrás que puede tener un pago reportado (como BABEL). */
export const DIAS_PAGO_REPORTADO = 62;

/** ¿El resultado pide capturar la promesa? (#7: lo decide la configuración, ya no el número 2). */
export function pidePromesa(tipo: { accion?: string } | null | undefined): boolean {
  return tipo?.accion === 'PROMESA';
}

/** ¿El resultado pide los datos de un pago que el cliente ya hizo? */
export function pidePago(tipo: { accion?: string } | null | undefined): boolean {
  return tipo?.accion === 'PAGO';
}

/** Error del pago reportado (null = está bien). */
export function errorPago(monto: number | null, fecha: string, medio: string, hoy: string, minFecha: string): string | null {
  if (!monto || monto < 0.01 || Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-6) return 'Captura el monto que pagó el cliente.';
  if (!fecha || fecha > hoy || fecha < minFecha) return `El día del pago debe ser de hoy a ${DIAS_PAGO_REPORTADO} días atrás.`;
  return medio ? null : 'Elige el medio de pago.';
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

/** Opciones que están dentro de otra; null = primer nivel (las de "¿Tuviste contacto?"). */
export function opcionesDe(idPadre: number | null, contacto: Contacto | null, tipos: readonly TipoGestion[]): TipoGestion[] {
  if (idPadre !== null) return tipos.filter((t) => t.idPadre === idPadre);
  return tipos.filter((t) => t.idPadre == null && !!contacto && !!t.contacto && (t.contacto === 'NO') === (contacto === 'no'));
}

/** Desde el primer nivel hasta la opción: [Tercero, Recado]. */
export function rutaDe(tipo: TipoGestion, tipos: readonly TipoGestion[]): TipoGestion[] {
  const ruta = [tipo];
  while (ruta[0].idPadre != null && ruta.length <= tipos.length) {
    const padre = tipos.find((t) => t.idTipoGestion === ruta[0].idPadre);
    if (!padre) break;
    ruta.unshift(padre);
  }
  return ruta;
}

/** Niveles que ya se ven: el primero y el que abre cada opción elegida. */
export function nivelesDe(contacto: Contacto | null, ruta: readonly number[], tipos: readonly TipoGestion[]): TipoGestion[][] {
  return [null, ...ruta].map((id) => opcionesDe(id, contacto, tipos)).filter((n) => n.length > 0);
}

/** Sin el permiso Negociar no salen las promesas con descuento (ni los niveles que solo tenían de esas). */
export function sinDescuentos(tipos: TipoGestion[]): TipoGestion[] {
  const conHijos = new Set(tipos.map((t) => t.idPadre));
  let quedan = tipos.filter((t) => !((t.regla?.descuentoMaximo ?? 0) > 0));
  for (;;) {
    const siguen = quedan.filter((t) => !conHijos.has(t.idTipoGestion) || quedan.some((h) => h.idPadre === t.idTipoGestion));
    if (siguen.length === quedan.length) return siguen;
    quedan = siguen;
  }
}

/** Error de las preguntas propias de la opción (null = está bien). Las revisa también el servidor. */
export function errorRespuestas(campos: readonly CampoGestion[], respuestas: Readonly<Record<string, string>>): string | null {
  for (const c of campos) {
    const valor = (respuestas[c.etiqueta] ?? '').trim();
    if (!valor) {
      if (c.obligatorio) return `Contesta “${c.etiqueta}”.`;
      continue;
    }
    if (c.tipo === 'DINERO' && !/^\d{1,12}(\.\d{1,2})?$/.test(valor)) return `Revisa el monto de “${c.etiqueta}”.`;
    if (c.tipo === 'NUMERO' && !/^-?\d{1,12}(\.\d{1,10})?$/.test(valor)) return `“${c.etiqueta}” debe ser un número.`;
  }
  return null;
}

export interface DatosComentario {
  resultado: Pick<TipoGestion, 'nombre' | 'contacto' | 'accion'> | null;
  /** Nombres de los niveles de arriba: [ACLARACIÓN]. */
  arriba?: string[];
  monto: number | null;
  fecha: string; // yyyy-MM-dd
  lugar: string;
  razonMora: string;
  /** Calendario de pagos en una línea (textoPlan). */
  plan?: string;
}

/** Comentario que se arma solo (como BABEL en la promesa); el gestor lo puede corregir. */
export function comentarioAutomatico(d: DatosComentario): string {
  const r = d.resultado;
  if (!r) return '';
  const quien = r.contacto === 'NO' ? 'SIN CONTACTO' : `SE CONTACTA CON ${r.contacto === 'TERCERO' ? 'TERCERO' : 'TITULAR'}`;
  if (pidePago(r)) {
    const partes = [`${quien} Y REPORTA PAGO`];
    if (d.monto && d.monto > 0) partes.push(`DE ${dinero(d.monto)}`);
    if (d.fecha) partes.push(`DEL ${fechaCorta(d.fecha)}`);
    if (d.lugar) partes.push(`POR ${d.lugar.toUpperCase()}`);
    return partes.join(' ') + '.';
  }
  if (!pidePromesa(r)) {
    // "Titular" y "Tercero" ya se dicen al principio; los demás niveles (Aclaración) sí se escriben.
    return `${quien}: ${[...(d.arriba ?? []).filter((n) => n !== r.contacto), r.nombre].join(', ')}.`;
  }
  const partes = [r.contacto === 'TERCERO' ? `${quien}, SE RESPONSABILIZA Y PROMETE PAGAR` : `${quien} Y PROMETE PAGAR`];
  if (d.monto && d.monto > 0) partes.push(dinero(d.monto));
  if (d.fecha) partes.push(`EL ${fechaCorta(d.fecha)}`);
  if (d.lugar) partes.push(`EN ${d.lugar.toUpperCase()}`);
  let texto = partes.join(' ') + '.';
  texto += ` ${[r.nombre, d.plan].filter(Boolean).join(': ').toUpperCase()}.`;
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

/** "PROMESA DE PAGO > PARCIAL" → "Promesa de pago › Parcial" (los catálogos vienen en mayúsculas; en pantalla se leen mejor así). */
export function nombreBonito(texto: string | null | undefined): string {
  if (!texto) return '';
  return texto
    .split(' > ')
    .map((x) => x.trim().toLowerCase())
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join(' › ');
}

/** "2026-12-01T10:05:33.123" → "10:05" (hora del servidor, sin convertir zona). */
export function horaDe(fecha: string | null | undefined): string {
  const m = /T?(\d{2}):(\d{2})/.exec((fecha ?? '').slice(10));
  return m ? `${m[1]}:${m[2]}` : '';
}

/** Aviso al abrir una cuenta que otro gestor ya tiene abierta. */
export function textoEnUso(abierta: readonly { usuario: string; desde: string }[]): string {
  if (abierta.length === 0) return '';
  const quien = abierta.map((a) => `${a.usuario} (desde las ${horaDe(a.desde)})`).join(', ');
  return abierta.length === 1
    ? `${quien} tiene abierta esta cuenta. Pónganse de acuerdo para no gestionarla dos veces.`
    : `${quien} tienen abierta esta cuenta. Pónganse de acuerdo para no gestionarla dos veces.`;
}

/** Franja mientras la tengo abierta: otro acaba de gestionarla. '' = nada nuevo. */
export function textoNovedades(gestiones: readonly { usuario: string; fecha: string; resultado: string }[]): string {
  if (gestiones.length === 0) return '';
  const detalle = [...gestiones]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((g) => `${g.usuario} a las ${horaDe(g.fecha)} (${nombreBonito(g.resultado)})`)
    .join('; ');
  return `Acaban de gestionar esta cuenta: ${detalle}.`;
}

/** Aviso antes de guardar: otros la gestionaron mientras yo la tenía abierta. */
export function textoConflicto(gestiones: readonly { usuario: string; fecha: string; resultado: string }[]): string {
  if (gestiones.length === 0) return '';
  const detalle = gestiones.map((g) => `${g.usuario} a las ${horaDe(g.fecha)} (${nombreBonito(g.resultado)})`).join('; ');
  return `Mientras tenías abierta esta cuenta la gestionaron: ${detalle}.`;
}

/**
 * Aviso "ya se gestionó hoy" (decisión del personal, 01/12/2026): SÍ se puede gestionar otra vez
 * (el cliente puede cambiar de opinión), pero el gestor debe saberlo. '' = no se ha gestionado hoy.
 * @param hoy fecha local "yyyy-MM-dd".
 */
export function textoGestionadaHoy(
  gestiones: readonly { fechaInicio: string; tipoGestion: string; empleado: string | null }[],
  hoy: string,
): string {
  const deHoy = gestiones.filter((g) => (g.fechaInicio ?? '').slice(0, 10) === hoy);
  if (deHoy.length === 0) return '';
  const ultima = [...deHoy].sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio))[0];
  const veces = deHoy.length === 1 ? '1 vez' : `${deHoy.length} veces`;
  const quien = ultima.empleado ? ` por ${ultima.empleado}` : '';
  return `Esta cuenta ya se gestionó hoy ${veces}. La última a las ${horaDe(ultima.fechaInicio)}${quien}: ${nombreBonito(ultima.tipoGestion)}. Puedes gestionarla otra vez si el cliente cambió de opinión.`;
}

/** Llamadas de la cuenta que todavía no pasan (ya no se marcan como realizadas). */
export function proximas<T extends { fechaHora: string; estatus: string }>(llamadas: T[], ahora: Date): T[] {
  return llamadas.filter((a) => a.estatus === 'PENDIENTE' && new Date(a.fechaHora) >= ahora);
}

/** Los mismos que valida el servidor (DeQuienTelefono.cs). */
export const PARENTESCOS = [
  'Esposo(a)',
  'Padre o madre',
  'Hijo(a)',
  'Hermano(a)',
  'Otro familiar',
  'Amigo(a)',
  'Vecino(a)',
  'Compañero(a) de trabajo',
  'Otro',
];

/** "Referido: LAURA PÉREZ · Hermano(a)", "Titular" o "—" si no se sabe. */
export function textoDeQuien(d: DeQuienTelefono | null | undefined): string {
  if (!d?.pertenece) return '—';
  return d.pertenece === 'TITULAR' ? 'Titular' : `Referido: ${[d.nombre, d.parentesco].filter(Boolean).join(' · ')}`;
}
