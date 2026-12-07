// =====================================================================================
//  Prueba de carga del CRM con k6: MUCHOS gestores y administradores trabajando a la vez.
//  SOLO contra tu PC o un servidor de PRUEBAS con una COPIA de la base. NUNCA producción.
//
//  Gestores simulados (K6G001...), cada uno con sus cuentas de la campaña ZZ CARGA K6:
//    buscan y abren cuentas, ven historial/teléfonos/promesas/pagos/domicilios/agenda, "hablan",
//    guardan gestiones (sin contacto, con contacto, promesa, pago), agendan, cambian domicilio,
//    agregan teléfonos, toman recesos, escriben su nota rápida y consultan su productividad.
//  Administradores simulados (K6A001...):
//    consultan empleados, usuarios, bajas, promesas, campañas, cargas y personal; dan de alta
//    empleados, les ponen horario y perfil, los bloquean/desbloquean, les restablecen contraseña,
//    los dan de baja y los reactivan; ponen y quitan permisos a SU perfil "K6 PERFIL ...";
//    revisan la configuración de la campaña.
//  Nunca tocan nada real: solo la campaña ZZ CARGA K6 y lo que ellos mismos crean (limpiar.sql lo borra).
// =====================================================================================
import http from 'k6/http';
import exec from 'k6/execution';
import { check, group, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.CARGA_URL || 'https://127.0.0.1:51276';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(BASE) && __ENV.CARGA_PERMITIR_REMOTO !== '1') {
  throw new Error(`${BASE} no es tu PC. Si es un servidor de PRUEBAS, pon $env:CARGA_PERMITIR_REMOTO = "1".`);
}
const CONTRASENA = __ENV.CARGA_CONTRASENA;
if (!CONTRASENA) throw new Error('Falta $env:CARGA_CONTRASENA (la misma que usaste en preparar.py).');

const GESTORES = parseInt(__ENV.CARGA_GESTORES || '50', 10);
const ADMINS = parseInt(__ENV.CARGA_ADMINS || '5', 10);
const MINUTOS = parseInt(__ENV.CARGA_MINUTOS || '15', 10);
const CUENTAS = parseInt(__ENV.CARGA_CUENTAS || '3000', 10);
const TOTAL = GESTORES + ADMINS;

// El servidor acepta 10 inicios de sesión por minuto por IP y aquí TODOS salen de tu PC:
// los usuarios simulados entran escalonados (~9 por minuto), como si llegaran al turno.
const rampaGestores = Math.max(1, Math.ceil(GESTORES / 7));
const rampaAdmins = Math.min(rampaGestores, Math.max(1, Math.ceil(ADMINS / 2)));

export const options = {
  insecureSkipTLSVerify: true, // certificado de desarrollo
  // La sesión vive en una cookie: k6 la borra en cada vuelta si no se le dice lo contrario.
  // Así cada usuario simulado se queda con su sesión, como un navegador abierto todo el turno.
  noCookiesReset: true,
  scenarios: {
    gestores: {
      executor: 'ramping-vus',
      exec: 'gestor',
      startVUs: 0,
      stages: [
        { duration: `${rampaGestores}m`, target: GESTORES },
        { duration: `${MINUTOS}m`, target: GESTORES },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
    administradores: {
      executor: 'ramping-vus',
      exec: 'administrador',
      startVUs: 0,
      stages: [
        { duration: `${rampaAdmins}m`, target: ADMINS },
        { duration: `${rampaGestores - rampaAdmins + MINUTOS}m`, target: ADMINS },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  // Metas: si no se cumplen, k6 lo marca en rojo al final.
  thresholds: {
    http_req_failed: ['rate<0.01'], // menos de 1 % de errores del servidor
    'http_req_duration{accion:iniciar_sesion}': ['p(95)<3000'],
    'http_req_duration{accion:buscar_cuenta}': ['p(95)<1500'],
    'http_req_duration{accion:abrir_cuenta}': ['p(95)<1500'],
    'http_req_duration{accion:historial_gestiones}': ['p(95)<1500'],
    'http_req_duration{accion:guardar_gestion}': ['p(95)<2000'],
    'http_req_duration{accion:guardar_promesa}': ['p(95)<2000'],
    'http_req_duration{accion:alta_empleado}': ['p(95)<3000'],
    'http_req_duration{accion:consulta_empleados}': ['p(95)<3000'],
    checks: ['rate>0.98'],
  },
};

// Un 400 es una regla del negocio (p. ej. "ya tiene una promesa activa"): no es caída del servidor,
// pero se cuenta aparte para revisarlo.
// 429 = "espera un minuto" del inicio de sesión (el script espera y reintenta): tampoco es falla del servidor.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 400, 429));
const rechazos = new Counter('rechazos_de_negocio');
const sesionesPerdidas = new Counter('sesiones_perdidas');
const limiteLogin = new Counter('limite_de_inicio_de_sesion');
const fallas = new Counter('fallas_del_servidor');
const avisadas = new Set(); // cada usuario simulado avisa UNA vez cada tipo de falla

// ------------------------------------------------------------------ utilerías
const azar = (min, max) => min + Math.random() * (max - min);
const entero = (min, max) => Math.floor(azar(min, max + 1));
const elegir = (lista) => (lista && lista.length ? lista[Math.floor(Math.random() * lista.length)] : null);
const seis = (n) => String(n).padStart(6, '0');
const tres = (n) => String(n).padStart(3, '0');
function fechaEnDias(d) {
  const f = new Date(Date.now() + d * 86_400_000);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
/** Letras A-Z para números (los nombres de empleado no llevan dígitos). */
function letras(n) {
  let s = '';
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26); } while (n > 0);
  return s;
}

let estado = null; // datos del usuario simulado (cada VU tiene los suyos)
let reentrar = false; // el servidor dijo 401: en la siguiente vuelta vuelve a iniciar sesión

function pedir(metodo, ruta, cuerpo, accion) {
  const r = http.request(metodo, `${BASE}${ruta}`, cuerpo === undefined ? null : JSON.stringify(cuerpo), {
    headers: { 'Content-Type': 'application/json', 'X-UnoContact-Crm': '1' },
    tags: { accion, name: accion },
  });
  if (r.status === 400) {
    rechazos.add(1, { accion });
    avisar(`RECHAZO ${accion} -> 400`, r);
  }
  if (r.status === 401) { sesionesPerdidas.add(1); reentrar = true; }
  const bien = (r.status >= 200 && r.status < 300) || r.status === 400 || r.status === 429;
  if (!bien) {
    fallas.add(1, { accion, estado: String(r.status) });
    avisar(`FALLA ${accion} -> ${r.status || 'sin respuesta'} ${r.error || ''}`, r);
  }
  check(r, { [`${accion} responde`]: () => bien });
  return r;
}
function avisar(que, r) {
  const clave = que.split(' -> ')[0] + (r.status || '');
  if (avisadas.has(clave)) return;
  avisadas.add(clave);
  const cuerpo = String(r.body || '').replace(/\s+/g, ' ').slice(0, 200);
  console.warn(`[VU ${exec.vu.idInTest}] ${que} | ${r.request ? r.request.method : ''} ${String(r.url).replace(BASE, '')} | ${cuerpo}`);
}
const json = (r) => {
  if (r.status < 200 || r.status >= 300 || !r.body) return null;
  try { return r.json(); } catch { return null; }
};

function iniciarSesion(usuario) {
  for (let intento = 1; intento <= 5; intento++) {
    const r = pedir('POST', '/api/acceso/iniciar', { usuario, contrasena: CONTRASENA }, 'iniciar_sesion');
    if (r.status === 200) {
      const s = json(pedir('GET', '/api/sesion', undefined, 'sesion'));
      return s;
    }
    if (r.status === 429) { limiteLogin.add(1); sleep(61); continue; } // límite de 10 por minuto: esperar como persona
    check(r, { [`${usuario} pudo entrar (¿corriste preparar.py?)`]: () => false });
    sleep(30);
    return null;
  }
  return null;
}

// ================================================================== GESTOR
function prepararGestor() {
  const n = exec.vu.idInTest;
  const usuario = `K6G${tres(n)}`;
  const s = iniciarSesion(usuario);
  if (!s) return null;
  const tipos = json(pedir('GET', '/api/gestion/tipos', undefined, 'tipificacion')) || [];
  const porId = new Map(tipos.map((t) => [t.idTipoGestion, t]));
  const padres = new Set(tipos.map((t) => t.idPadre).filter((x) => x));
  const contactoDe = (t) => { for (let x = t; x; x = porId.get(x.idPadre)) if (x.contacto) return x.contacto; return null; };
  const hojas = tipos.filter((t) => !padres.has(t.idTipoGestion));
  const porCuenta = Math.max(1, Math.floor(CUENTAS / TOTAL));
  return {
    n,
    usuario,
    sinContacto: hojas.filter((t) => !contactoDe(t) && t.accion === 'COMENTARIO'),
    conContacto: hojas.filter((t) => contactoDe(t) && t.accion === 'COMENTARIO'),
    promesa: hojas.filter((t) => t.accion === 'PROMESA'),
    pago: hojas.filter((t) => t.accion === 'PAGO'),
    reglas: json(pedir('GET', '/api/gestion/reglas', undefined, 'reglas')) || { promesaDiasMaximo: 7 },
    opciones: json(pedir('GET', '/api/gestion/opciones', undefined, 'opciones')) || [],
    recesos: json(pedir('GET', '/api/herramientas/tipos-receso', undefined, 'tipos_receso')) || [],
    // Sus cuentas: un bloque propio para que dos gestores no choquen en la misma
    primera: (n - 1) * porCuenta + 1,
    ultima: n * porCuenta,
  };
}

function respuestas(t) {
  return (t.campos || []).filter((c) => c.obligatorio).map((c) => ({
    etiqueta: c.etiqueta,
    valor: { NUMERO: '1', DINERO: '100', FECHA: fechaEnDias(0), LISTA: (c.opciones || [''])[0], SINO: 'SI' }[c.tipo] || 'Carga k6',
  }));
}
/**
 * La promesa como la arma la pantalla de Gestión (negociacion-reglas.ts > capturaDe):
 *  UNICO = un pago libre · SALDO = un pago por el saldo exacto · FIJOS = varios pagos libres
 *  NEGOCIAR = varios pagos que suman exacto el saldo. Pago inicial (número 0) si la opción lo obliga.
 */
function planPromesa(regla, saldo, primerPago) {
  const r = regla || { calculo: 'LIBRE', inicial: 'NO', pagosMinimo: 1, pagosMaximo: 1, frecuencias: [], descuentoMaximo: 0 };
  const debe = saldo && saldo > 0 ? saldo : 1000;
  const varios = (r.pagosMaximo || 1) > 1 || r.inicial !== 'NO';
  const captura = r.calculo === 'LIBRE' ? (varios ? 'FIJOS' : 'UNICO') : (varios || r.descuentoMaximo > 0 ? 'NEGOCIAR' : 'SALDO');
  if (captura === 'UNICO') return { monto: Math.min(debe, entero(200, 2000)), negociacion: null };
  if (captura === 'SALDO') return { monto: debe, negociacion: null };

  const n = Math.max(r.pagosMinimo || 1, Math.min(3, r.pagosMaximo || 1));
  const conInicial = r.inicial === 'OBLIGATORIO';
  const frecuencia = (r.frecuencias && r.frecuencias[0]) || 'MENSUAL';
  const paso = { SEMANAL: 7, QUINCENAL: 15, MENSUAL: 30 }[frecuencia] || 30;
  const total = Math.round((captura === 'NEGOCIAR' ? debe : Math.min(debe, 600 * n)) * 100); // en centavos
  const inicial = conInicial ? Math.round(total * 0.1) : 0;
  const cada = Math.floor((total - inicial) / n);
  const pagos = [];
  let dia = 0;
  if (conInicial) pagos.push({ numero: 0, fecha: primerPago, monto: inicial / 100 });
  for (let i = 1; i <= n; i++) {
    const ultimo = i === n;
    pagos.push({
      numero: i,
      fecha: pagos.length ? fechaDesde(primerPago, (dia += paso)) : primerPago,
      monto: (ultimo ? total - inicial - cada * (n - 1) : cada) / 100, // el último absorbe los centavos
    });
  }
  return {
    monto: pagos[0].monto, // la promesa es el primer pago
    negociacion: { saldo: debe, porcentajeDescuento: 0, frecuencia, pagos },
  };
}
function fechaDesde(fecha, dias) {
  const [a, m, d] = fecha.split('-').map(Number);
  const f = new Date(a, m - 1, d + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

const opcion = (tipo) => (elegir(estado.opciones.filter((o) => o.tipo === tipo)) || {}).nombre || null;

function trabajarCuenta() {
  const numero = `K6-${seis(entero(estado.primera, estado.ultima))}`;
  const lista = json(pedir('GET', `/api/gestion/cuentas?texto=${numero}`, undefined, 'buscar_cuenta'));
  const c = lista && lista[0];
  if (!c) return;
  const id = c.idCuenta;
  let telefonos = [];
  group('abrir cuenta', () => {
    pedir('GET', `/api/gestion/cuentas/${id}`, undefined, 'abrir_cuenta');
    telefonos = json(pedir('GET', `/api/gestion/cuentas/${id}/telefonos`, undefined, 'telefonos')) || [];
    pedir('GET', `/api/gestion/cuentas/${id}/datos-campana`, undefined, 'datos_campana');
    pedir('GET', `/api/gestion/cuentas/${id}/gestiones`, undefined, 'historial_gestiones');
    pedir('GET', `/api/gestion/cuentas/${id}/promesas`, undefined, 'historial_promesas');
    pedir('GET', `/api/gestion/cuentas/${id}/pagos-reportados`, undefined, 'historial_pagos');
    pedir('GET', `/api/gestion/cuentas/${id}/demograficos`, undefined, 'domicilios');
    pedir('GET', `/api/herramientas/negociaciones/${id}`, undefined, 'negociaciones');
    pedir('GET', `/api/herramientas/agenda/${id}`, undefined, 'agenda_cuenta');
    pedir('POST', `/api/gestion/cuentas/${id}/presencia`, { desde: null }, 'presencia');
  });

  const hablar = azar(8, 25);
  sleep(hablar); // en llamada
  pedir('POST', `/api/gestion/cuentas/${id}/presencia`, { desde: null }, 'presencia');

  const tel = elegir(telefonos);
  const r = Math.random();
  const tipo =
    r < 0.55 ? elegir(estado.sinContacto)
    : r < 0.80 ? elegir(estado.conContacto)
    : r < 0.95 ? elegir(estado.promesa)
    : elegir(estado.pago);
  if (!tipo) return;
  const esPago = tipo.accion === 'PAGO';
  const g = json(pedir('POST', `/api/gestion/cuentas/${id}/gestiones`, {
    idCuenta: id,
    idTipoGestion: tipo.idTipoGestion,
    comentario: `Prueba de carga k6 ${tipo.nombre}`,
    idTelefono: tel ? tel.idTelefono : null,
    telefonoMarcado: tel ? tel.numero : null,
    inbound: Math.random() < 0.1,
    tiempoLlamadaSegundos: Math.round(hablar),
    tiempoEscrituraSegundos: entero(5, 40),
    tiempoMuertoSegundos: entero(2, 30),
    pago: esPago ? { monto: entero(100, 900), fecha: fechaEnDias(0), medioPago: 'TRANSFERENCIA' } : null,
    respuestas: respuestas(tipo),
  }, 'guardar_gestion'));

  if (g && tipo.accion === 'PROMESA') {
    const dias = Math.max(1, Math.min(estado.reglas.promesaDiasMaximo || 7, 7));
    const fecha = fechaEnDias(entero(1, dias));
    const plan = planPromesa(tipo.regla, c.saldo, fecha);
    pedir('POST', `/api/gestion/cuentas/${id}/promesas`, {
      idCuenta: id,
      idGestion: g.id,
      monto: plan.monto,
      fechaPromesa: fecha,
      negociacion: plan.negociacion,
      lugarPago: opcion('LUGAR_PAGO'),
      fuenteIngreso: opcion('FUENTE_INGRESO'),
      razonMora: opcion('RAZON_MORA'),
      notas: 'Promesa de prueba de carga k6',
      idTipoGestion: tipo.idTipoGestion,
    }, 'guardar_promesa');
  }
  if (Math.random() < 0.15) {
    const manana = new Date(Date.now() + 86_400_000);
    manana.setHours(10, entero(0, 59), 0, 0);
    pedir('POST', '/api/herramientas/agenda', {
      idCuenta: id, fechaHora: manana.toISOString(), telefono: tel ? tel.numero : null, asunto: 'Volver a llamar (carga k6)',
    }, 'agendar');
  }
  if (Math.random() < 0.04) {
    pedir('PUT', `/api/herramientas/demograficos/${id}`, {
      idCuenta: id, idDemografico: null, calle: 'CALLE CARGA K6 123', colonia: 'CENTRO', codigoPostal: '06000',
      delegacion: 'CUAUHTEMOC', estado: 'CIUDAD DE MEXICO', email: null,
    }, 'cambiar_domicilio');
  }
  if (Math.random() < 0.03) {
    pedir('POST', `/api/gestion/cuentas/${id}/telefonos`, {
      numero: `57${String(entero(0, 99_999_999)).padStart(8, '0')}`, tipo: 'CELULAR', calificacion: null, origen: 'GESTOR',
    }, 'agregar_telefono');
  }
  pedir('GET', `/api/gestion/cuentas/${id}/gestiones`, undefined, 'historial_gestiones');
  pedir('GET', '/api/gestion/productividad', undefined, 'productividad');
  pedir('DELETE', `/api/gestion/cuentas/${id}/presencia`, undefined, 'cerrar_cuenta');
}

function tomarReceso() {
  const tipo = elegir(estado.recesos);
  if (!tipo) return;
  const r = json(pedir('POST', '/api/herramientas/recesos', { texto: tipo.nombre }, 'iniciar_receso'));
  if (!r) return;
  // En receso la pantalla pregunta cada 15 s si hay receso programado
  const fin = Date.now() + azar(30, 90) * 1000;
  while (Date.now() < fin) { sleep(15); pedir('GET', '/api/receso-programado', undefined, 'receso_programado'); }
  pedir('POST', `/api/herramientas/recesos/${r.idReceso}/fin`, undefined, 'terminar_receso');
}

function notaRapida() {
  const n = json(pedir('GET', '/api/nota-rapida', undefined, 'leer_nota')) || {};
  pedir('PUT', '/api/nota-rapida', {
    texto: `Pendientes de la prueba de carga ${new Date().toISOString()}`,
    color: n.color || null, estado: n.estado || 'cerrada', x: n.x ?? null, y: n.y ?? null, fantasma: false,
  }, 'guardar_nota');
}

function buscarComoPersona() {
  // Búsquedas más pesadas: por nombre y por teléfono
  pedir('GET', `/api/gestion/cuentas?texto=${encodeURIComponent(`CLIENTE CARGA ${seis(estado.primera).slice(0, 4)}`)}`, undefined, 'buscar_nombre');
  pedir('GET', `/api/gestion/cuentas?texto=55${String(entero(0, 9999)).padStart(4, '0')}`, undefined, 'buscar_telefono');
}

/** Al empezar cada vuelta: primera vez = prepara; si perdió la sesión = vuelve a entrar. */
function listo(preparar) {
  if (!estado) { estado = preparar(); reentrar = false; return Boolean(estado); }
  if (reentrar) { reentrar = false; return Boolean(iniciarSesion(estado.usuario)); }
  return true;
}

export function gestor() {
  if (!listo(prepararGestor)) return;
  pedir('GET', '/api/receso-programado', undefined, 'receso_programado'); // la pantalla lo pregunta cada minuto
  const r = Math.random();
  if (r < 0.70) trabajarCuenta();
  else if (r < 0.78) tomarReceso();
  else if (r < 0.86) notaRapida();
  else if (r < 0.94) {
    pedir('GET', '/api/gestion/productividad', undefined, 'productividad');
    pedir('GET', '/api/herramientas/recesos', undefined, 'mis_recesos');
  } else buscarComoPersona();
  sleep(azar(2, 8)); // tiempo muerto entre llamadas
}

// ================================================================== ADMINISTRADOR
const PERMISOS_A = ['inicio', 'gestion-nueva', 'herramientas-calculadora'];
const PERMISOS_B = ['inicio', 'gestion-nueva', 'gestion-negociar', 'herramientas-calculadora', 'herramientas-notas'];

function prepararAdmin() {
  const n = exec.vu.idInTest;
  const usuario = `K6A${tres(n)}`;
  const s = iniciarSesion(usuario);
  if (!s) return null;
  const catalogos = json(pedir('GET', '/api/catalogos', undefined, 'catalogos')) || {};
  const causas = json(pedir('GET', '/api/bajas/causas', undefined, 'causas_baja')) || [];
  const nombrePerfil = `K6 PERFIL A${tres(n)}`;
  const buscar = (lista) => (lista || []).find((p) => p.nombre.toUpperCase() === nombrePerfil);
  let perfiles = json(pedir('GET', '/api/configuracion/perfiles', undefined, 'perfiles'));
  if (!buscar(perfiles)) {
    perfiles = json(pedir('POST', '/api/configuracion/perfiles',
      { idPerfil: null, nombre: nombrePerfil, descripcion: 'Perfil de la prueba de carga k6', activo: true }, 'crear_perfil'));
  }
  return {
    n,
    usuario,
    idCartera: s.idCartera,
    idPuesto: ((catalogos.puestos || [])[0] || {}).idPuesto || 1,
    idSexo: ((catalogos.sexos || [])[0] || {}).idSexo || 1,
    idCausaBaja: (causas[0] || {}).idCausaBaja || 1,
    miPerfil: (buscar(perfiles) || {}).idPerfil,
    gestor: ((perfiles || []).find((p) => p.nombre === 'Gestor') || {}).idPerfil || 1,
    altas: 0,
    alternar: false,
  };
}

function consultas() {
  const k = estado.idCartera;
  pedir('GET', `/api/empleados?idCartera=${k}&nombre=CARGA`, undefined, 'consulta_empleados');
  pedir('GET', '/api/usuarios', undefined, 'consulta_usuarios');
  pedir('GET', '/api/bajas?nombre=CARGA', undefined, 'consulta_bajas');
  pedir('GET', '/api/promesas', undefined, 'consulta_promesas');
  pedir('GET', '/api/campanas', undefined, 'consulta_campanas');
  pedir('GET', `/api/cargas?idCartera=${k}`, undefined, 'consulta_cargas');
  pedir('GET', '/api/carteras/personal', undefined, 'consulta_personal');
  pedir('GET', '/api/empleados/altas', undefined, 'consulta_altas');
}

// El alta no acepta números en los apellidos: los empleados que dan de alta los admins se llaman "CARGA KSEIS ...".
function cicloEmpleado() {
  estado.altas += 1;
  const materno = `ALTA ${letras(estado.n)} ${letras(estado.altas + Math.floor(Math.random() * 1e6))}`;
  const alta = json(pedir('POST', '/api/empleados', {
    idPuesto: estado.idPuesto, idSexo: estado.idSexo, horaEntrada: null, horaSalida: null,
    nombre: 'CARGA', paterno: 'KSEIS', materno, confirmarHomonimo: true, aplicaHorario: false,
    carteras: [estado.idCartera], carteraPrincipal: estado.idCartera, idPerfil: estado.gestor,
  }, 'alta_empleado'));
  if (!alta || !alta.idEmpleado) return;
  const id = alta.idEmpleado;
  sleep(azar(2, 5));
  pedir('GET', `/api/empleados/${id}/permisos`, undefined, 'ver_empleado');
  pedir('GET', `/api/empleados/${id}/campanas`, undefined, 'ver_empleado');
  // Horario y perfil
  pedir('PUT', `/api/empleados/${id}`, {
    nombre: 'CARGA', paterno: 'KSEIS', materno, idPuesto: estado.idPuesto, idSexo: estado.idSexo,
    horaEntrada: '09:00:00', horaSalida: '18:00:00', aplicaHorario: true,
    asignaPerfil: Boolean(estado.miPerfil), idPerfil: estado.miPerfil || estado.gestor,
  }, 'editar_empleado');
  // Usuario: bloquear, desbloquear, restablecer contraseña
  const usuarios = json(pedir('GET', '/api/usuarios', undefined, 'consulta_usuarios')) || [];
  const u = usuarios.find((x) => alta.usuario && x.usuario === alta.usuario);
  if (u) {
    pedir('POST', `/api/usuarios/${u.idUsuario}/bloquear`, undefined, 'bloquear');
    pedir('POST', `/api/usuarios/${u.idUsuario}/desbloquear`, undefined, 'desbloquear');
    pedir('POST', `/api/usuarios/${u.idUsuario}/restablecer`, undefined, 'restablecer_contrasena');
  }
  // Baja y, a veces, reactivación
  if (Math.random() < 0.6) {
    sleep(azar(2, 5));
    pedir('POST', `/api/bajas/${id}`, { idCausaBaja: estado.idCausaBaja, comentario: 'Baja de la prueba de carga k6', fechaBaja: null }, 'baja');
    if (Math.random() < 0.5) pedir('POST', `/api/bajas/${id}/reactivar`, { comentario: 'Reactivación de la prueba de carga k6' }, 'reactivar');
  }
}

function permisos() {
  if (!estado.miPerfil) return;
  estado.alternar = !estado.alternar;
  pedir('PUT', `/api/configuracion/perfiles/${estado.miPerfil}/permisos`,
    { permisos: estado.alternar ? PERMISOS_B : PERMISOS_A }, 'cambiar_permisos');
  pedir('GET', `/api/permisos/perfil/${estado.miPerfil}`, undefined, 'ver_permisos');
}

function revisarConfiguracion() {
  const k = estado.idCartera;
  pedir('GET', '/api/configuracion/perfiles', undefined, 'perfiles');
  pedir('GET', '/api/configuracion/puestos', undefined, 'puestos');
  pedir('GET', `/api/configuracion/tipos-receso?idCartera=${k}`, undefined, 'config_recesos');
  pedir('GET', '/api/configuracion/recesos-programados', undefined, 'recesos_programados');
  pedir('GET', `/api/configuracion/inactividad/${k}`, undefined, 'config_sesion');
  pedir('GET', `/api/configuracion/listas/LUGAR_PAGO/${k}`, undefined, 'config_listas');
  pedir('GET', `/api/configuracion/campanas/${k}/tipificacion`, undefined, 'config_tipificacion');
}

export function administrador() {
  if (!listo(prepararAdmin)) return;
  const r = Math.random();
  if (r < 0.35) consultas();
  else if (r < 0.70) cicloEmpleado();
  else if (r < 0.85) permisos();
  else revisarConfiguracion();
  sleep(azar(5, 20)); // un administrador no hace clics sin parar
}
