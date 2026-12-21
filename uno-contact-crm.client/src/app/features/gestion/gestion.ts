import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import {
  CuentaDetalle,
  CuentaResumen,
  DatoCampana,
  DemograficoResumen,
  GestionResumen,
  OpcionGestion,
  ProductividadDia,
  PagoReportadoResumen,
  PromesaResumen,
  ResultadoAnulacion,
  ResultadoCancelacion,
  TelefonoResumen,
  GestionAjena,
  ReglasCampana,
  TipoGestion,
  UsoCuenta,
} from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { AgendaResumen, NegociacionResumen, TipoReceso } from '../../core/herramientas/herramientas.models';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { RecesoService } from '../../core/herramientas/receso.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import {
  Contacto,
  DIAS_PAGO_REPORTADO,
  errorPago,
  errorPromesa,
  errorRespuestas,
  nivelesDe,
  rutaDe,
  sinDescuentos,
  pidePago,
  textoConflicto,
  textoGestionadaHoy,
  textoEnUso,
  textoNovedades,
  pidePromesa,
  proximas,
  textoDeQuien,
  comentarioAutomatico,
  dinero,
  fechaCorta,
  fechaLocal,
  mmss,
  nombreBonito,
  telefonoBonito,
  valorDato,
} from './gestion-reglas';
import { Bienvenida } from '../../shared/bienvenida/bienvenida';
import { Frecuencia, Plan, REGLA_ABIERTA, calcularPagosFijos, capturaDe, frecuenciasDe, textoPlan } from './negociacion-reglas';
import { DatosNegociar, NegociarDialogo } from './negociar-dialogo';
import { CancelarPromesaDialogo, DatosCancelarPromesa } from './cancelar-promesa-dialogo';
import { AnularGestionDialogo, DatosAnularGestion } from './anular-gestion-dialogo';
import { DatosDomicilio, DomicilioDialogo } from './domicilio-dialogo';
import { DatosTelefono, TelefonoDialogo } from './telefono-dialogo';

type Pestana = 'gestiones' | 'promesas' | 'negociaciones' | 'pagos' | 'agenda' | 'domicilios';

/**
 * Gestión en UNA sola pantalla (30/11/2026; reemplaza a FRM_GESTION_CARTERA y sus ventanas).
 * Buscar → carátula (datos del layout marcados "Gestor") → teléfono → ¿Tuviste contacto? →
 * ¿Qué pasó? → promesa / comentario automático / siguiente llamada → Guardar (Ctrl+Enter).
 * La campaña SIEMPRE es la de la sesión (lo vuelve a validar el servidor).
 */
@Component({
  selector: 'app-gestion',
  imports: [Bienvenida, FormsModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatMenuModule, MatProgressBarModule],
  templateUrl: './gestion.html',
  styleUrl: './gestion.css',
})
export class Gestion {
  private readonly servicio = inject(GestionService);
  private readonly herramientas = inject(HerramientasService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  protected readonly recesos = inject(RecesoService);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly campana = computed(() => this.sesion.sesion()?.cartera ?? '');
  protected readonly hoy = fechaLocal(new Date());
  /** Reglas de la promesa de la campaña (#7); por defecto las de BABEL hasta que carguen. */
  protected readonly reglas = signal<ReglasCampana>({
    promesaDiasMaximo: 30,
    promesaTopeSaldo: false,
    montoMinimo: 0.5,
    promesasActivasMaximo: 1,
  });
  protected readonly maxPromesa = computed(() =>
    fechaLocal(new Date(Date.now() + this.reglas().promesaDiasMaximo * 86_400_000)),
  );
  protected readonly dinero = dinero;
  protected readonly fechaCorta = fechaCorta;
  protected readonly telefonoBonito = telefonoBonito;
  protected readonly valorDato = valorDato;
  protected readonly textoDeQuien = textoDeQuien;
  protected readonly nombreBonito = nombreBonito;

  // ---------- Búsqueda ----------
  protected readonly texto = signal('');
  protected readonly resultados = signal<CuentaResumen[]>([]);
  protected readonly buscando = signal(false);
  protected readonly mostrarResultados = signal(false);
  private readonly campoBuscar = viewChild.required<ElementRef<HTMLInputElement>>('campoBuscar');
  private busquedaPendiente?: ReturnType<typeof setTimeout>;

  // ---------- Cuenta abierta ----------
  protected readonly cuenta = signal<CuentaDetalle | null>(null);
  protected readonly datosCampana = signal<DatoCampana[]>([]);
  /** Con muchos datos (ej. 93) se ven solo los que traen valor, en pocos renglones; "Ver todos" abre el resto. */
  protected readonly muchosDatos = computed(() => this.datosCampana().length > 18);
  protected readonly verTodosDatos = signal(false);
  protected readonly datosVisibles = computed(() =>
    this.muchosDatos() && !this.verTodosDatos() ? this.datosCampana().filter((d) => d.valor) : this.datosCampana(),
  );
  protected readonly telefonos = signal<TelefonoResumen[]>([]);
  protected readonly gestiones = signal<GestionResumen[]>([]);
  protected readonly promesas = signal<PromesaResumen[]>([]);
  protected readonly agenda = signal<AgendaResumen[]>([]);
  protected readonly domicilios = signal<DemograficoResumen[]>([]);
  protected readonly negociaciones = signal<NegociacionResumen[]>([]);
  protected readonly pagosReportados = signal<PagoReportadoResumen[]>([]);
  protected readonly cargandoCuenta = signal(false);
  protected readonly ultimaGestion = computed(() => this.gestiones()[0] ?? null);
  /** Promesas ACTIVAS (pendientes con fecha de hoy en adelante), la más próxima primero. */
  private readonly promesasActivas = computed(() =>
    this.promesas()
      .filter((p) => p.estatus === 'PENDIENTE' && p.fechaPromesa.slice(0, 10) >= this.hoy)
      .sort((a, b) => a.fechaPromesa.localeCompare(b.fechaPromesa)),
  );
  protected readonly promesaActiva = computed(() => this.promesasActivas()[0] ?? null);
  /** Por qué ya no cabe otra promesa ('' = sí cabe). Cuántas puede tener lo decide la campaña. */
  protected readonly sinCupo = computed(() => {
    const activas = this.promesasActivas();
    if (activas.length < this.reglas().promesasActivasMaximo) return '';
    return activas.length === 1
      ? `ya tiene una promesa activa por ${dinero(activas[0].monto)} para el ${fechaCorta(activas[0].fechaPromesa)}`
      : `ya tiene ${activas.length} promesas activas, el máximo`;
  });
  protected readonly pestana = signal<Pestana>('gestiones');

  // ---------- Captura de la gestión ----------
  private readonly arbol = signal<TipoGestion[]>([]);
  /** Dar descuento pide el permiso Negociar. */
  private readonly tipos = computed(() => (this.puedeNegociar() ? this.arbol() : sinDescuentos(this.arbol())));
  protected readonly idTelefono = signal<number | null>(null);
  protected readonly entrante = signal(false);
  protected readonly contacto = signal<Contacto | null>(null);
  /** Lo elegido en cada nivel del árbol: [Tercero, Recado]. */
  protected readonly camino = signal<number[]>([]);
  /** Lo contestado en las preguntas de la opción. */
  protected readonly respuestas = signal<Record<string, string>>({});
  /** Monto del pago reportado o de la promesa (con pagos fijos: inicial y montoPago). */
  protected readonly monto = signal<number | null>(null);
  protected readonly inicial = signal<number | null>(null);
  protected readonly montoPago = signal<number | null>(null);
  protected readonly numeroPagos = signal<number | null>(null);
  protected readonly frecuencia = signal<Frecuencia>('MENSUAL');
  protected readonly fechaPago = signal('');
  protected readonly minFechaPago = fechaLocal(new Date(Date.now() - DIAS_PAGO_REPORTADO * 86_400_000));
  protected readonly fechaPromesa = signal('');
  protected readonly lugar = signal('');
  /** Negociación hecha en la ventana Negociar: su primer pago es la promesa. Se guarda con la gestión. */
  protected readonly negociacion = signal<Plan | null>(null);
  protected readonly textoPlan = textoPlan;
  protected readonly puedeNegociar = computed(() => this.sesion.tienePermiso('gestion-negociar'));
  protected readonly razonMora = signal('');
  protected readonly fuenteIngreso = signal('');
  protected readonly comentarioEditado = signal<string | null>(null);
  protected readonly proxFecha = signal('');
  protected readonly proxHora = signal('');
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  protected readonly niveles = computed(() => nivelesDe(this.contacto(), this.camino(), this.tipos()));
  /** La campaña todavía no arma su árbol (en la base nueva cada campaña hace el suyo). */
  protected readonly sinArbol = computed(() => this.tipos().length === 0);
  /** Las elegidas, nivel por nivel. */
  protected readonly elegidas = computed(() => this.camino().flatMap((id) => this.tipos().find((t) => t.idTipoGestion === id) ?? []));
  /** Opción final elegida; null = todavía falta un nivel. */
  protected readonly resultado = computed(() => (this.niveles().length > this.camino().length ? null : (this.elegidas().at(-1) ?? null)));
  protected readonly campos = computed(() => this.resultado()?.campos ?? []);
  protected readonly regla = computed(() => this.resultado()?.regla ?? null);
  protected readonly captura = computed(() => capturaDe(this.regla()));
  protected readonly frecuencias = computed(() => frecuenciasDe(this.regla() ?? REGLA_ABIERTA).filter((f) => f.valor !== 'UN SOLO PAGO'));
  protected readonly esPromesa = computed(() => pidePromesa(this.resultado()));
  protected readonly esPago = computed(() => pidePago(this.resultado()));
  private readonly pagosFijos = computed(() =>
    calcularPagosFijos(
      {
        inicial: this.inicial(),
        monto: this.montoPago(),
        numeroPagos: this.numeroPagos(),
        frecuencia: this.frecuencia(),
        primerPago: this.fechaPromesa(),
        saldo: this.cuenta()?.saldo ?? null,
      },
      this.regla() ?? REGLA_ABIERTA,
    ),
  );
  /** Calendario que se guarda con la promesa: el de Negociar o el de los pagos fijos. null = un solo pago o faltan datos. */
  protected readonly plan = computed<Plan | null>(() => {
    if (this.negociacion()) return this.negociacion();
    const p = this.captura() === 'FIJOS' ? this.pagosFijos() : null;
    return typeof p === 'string' ? null : p;
  });
  /** La promesa es el primer pago. */
  private readonly montoPromesa = computed(() => (this.captura() === 'FIJOS' ? (this.plan()?.pagos[0].monto ?? null) : this.monto()));
  /** Cómo quedará calificado el teléfono al guardar (lo decide el resultado, como BABEL). */
  protected readonly calificacionResultado = computed(
    () => this.resultado()?.calificacion ?? null,
  );
  protected readonly telefonoElegido = computed(() => this.telefonos().find((t) => t.idTelefono === this.idTelefono()) ?? null);
  protected readonly comentarioSugerido = computed(() =>
    comentarioAutomatico({
      resultado: this.resultado(),
      arriba: this.elegidas().slice(0, -1).map((t) => t.nombre),
      monto: this.esPromesa() ? this.montoPromesa() : this.monto(),
      fecha: this.esPago() ? this.fechaPago() : this.fechaPromesa(),
      lugar: this.lugar(),
      razonMora: this.razonMora(),
      plan: this.plan() ? textoPlan(this.plan()!) : '',
    }),
  );
  /** Lo que se ve en el comentario: lo que escribió el gestor o el automático. */
  protected readonly comentario = computed(() => this.comentarioEditado() ?? this.comentarioSugerido());

  // ---------- Cronómetros (como BABEL: llamada, escritura, sin gestionar) ----------
  protected readonly tLlamada = signal(0);
  protected readonly tEscritura = signal(0);
  protected readonly tMuerto = signal(0);
  protected readonly fase = computed<'llamada' | 'escritura' | 'muerto'>(() =>
    this.contacto() ? 'escritura' : this.idTelefono() ? 'llamada' : 'muerto',
  );
  protected readonly mmss = mmss;

  // ---------- Catálogos de la captura y productividad del día (servidor) ----------
  private readonly opcionesGestion = signal<OpcionGestion[]>([]);
  protected readonly lugaresPago = computed(() => this.opcionesGestion().filter((o) => o.tipo === 'LUGAR_PAGO'));
  protected readonly razonesMora = computed(() => this.opcionesGestion().filter((o) => o.tipo === 'RAZON_MORA'));
  protected readonly fuentesIngreso = computed(() => this.opcionesGestion().filter((o) => o.tipo === 'FUENTE_INGRESO'));
  protected readonly productividad = signal<ProductividadDia | null>(null);


  constructor() {
    const reloj = setInterval(() => {
      if (this.recesos.activo()) return; // en receso no corren los cronómetros de gestión
      const f = this.fase();
      if (f === 'llamada') this.tLlamada.update((n) => n + 1);
      else if (f === 'escritura') this.tEscritura.update((n) => n + 1);
      else this.tMuerto.update((n) => n + 1);
    }, 1000);
    // Latido cada 15 s: "la sigo teniendo abierta", quién más la tiene y si otro la acaba de gestionar (02/12/2026).
    const latido = setInterval(() => void this.latir(), 15_000);
    // En llamada o capturando: un receso programado le espera unos minutos para que termine y guarde.
    effect(() => this.recesos.ocupado.set(this.fase() !== 'muerto' || this.guardando()));
    inject(DestroyRef).onDestroy(() => {
      this.recesos.ocupado.set(false);
      clearInterval(reloj);
      clearInterval(latido);
      clearTimeout(this.busquedaPendiente);
      if (this.idAbierta) void this.servicio.liberar(this.idAbierta).catch(() => undefined);
    });
    void this.inicializar();
  }

  private async inicializar(): Promise<void> {
    try {
      await this.cargarConfiguracion();
      void this.cargarProductividad();
      const id = Number(this.ruta.snapshot.queryParamMap.get('id'));
      if (id > 0) await this.abrir(id);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar Gestión.'));
    }
  }

  /** Árbol, listas y reglas de la campaña. Se repite con cada cuenta: lo que cambien en Configuración llega sin volver a entrar. */
  private async cargarConfiguracion(): Promise<void> {
    const [tipos, opciones, reglas] = await Promise.all([
      this.servicio.tipos(),
      this.servicio.opciones(),
      this.servicio.reglas().catch(() => null),
    ]);
    if (this.contacto()) return; // ya empezó a capturar: se queda con lo que está viendo
    if (reglas) this.reglas.set(reglas);
    this.opcionesGestion.set(opciones);
    this.arbol.set(tipos);
  }

  private async cargarProductividad(): Promise<void> {
    try {
      this.productividad.set(await this.servicio.productividad());
    } catch {
      /* no detiene la pantalla */
    }
  }

  // ================= Receso (la pantalla de receso la muestra el marco de la app) =================
  protected iniciarReceso(tipo: TipoReceso): void {
    if (this.contacto()) {
      this.avisos.aviso('Guarda o cancela la gestión que estás capturando antes de irte a receso.');
      return;
    }
    this.recesos.pedir(tipo); // pide confirmación: un clic por error no lo inicia
  }

  // ================= Búsqueda =================
  protected escribir(valor: string): void {
    this.texto.set(valor);
    clearTimeout(this.busquedaPendiente);
    if (valor.trim().length < 3) {
      this.resultados.set([]);
      this.mostrarResultados.set(false);
      return;
    }
    // Espera a que deje de escribir (no consulta en cada tecla).
    this.busquedaPendiente = setTimeout(() => void this.buscar(), 350);
  }

  protected async buscar(): Promise<void> {
    const texto = this.texto().trim();
    if (texto.length < 3) return;
    this.buscando.set(true);
    try {
      const r = await this.servicio.consultarCuentas(texto);
      this.resultados.set(r.slice(0, 50));
      this.mostrarResultados.set(true);
      if (r.length === 1) await this.elegir(r[0]);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron buscar las cuentas.'));
    } finally {
      this.buscando.set(false);
    }
  }

  protected async elegir(c: CuentaResumen): Promise<void> {
    this.mostrarResultados.set(false);
    this.texto.set('');
    if (this.contacto()) {
      // La misma cuenta: se queda como está. Otra: se pregunta, para no borrar lo capturado sin avisar.
      if (c.idCuenta !== this.cuenta()?.idCuenta) this.porConfirmar.set(c);
      return;
    }
    await this.abrir(c.idCuenta);
  }

  // ================= Cuenta en uso / gestiones de otros (01/12/2026) =================
  /** Otros gestores con esta cuenta abierta ahora mismo. */
  protected readonly enUsoPor = signal<UsoCuenta[]>([]);
  protected readonly textoEnUso = computed(() => textoEnUso(this.enUsoPor()));
  /** "Ya se gestionó hoy…" (se permite otra gestión; solo se avisa). '' = no. */
  protected readonly textoGestionadaHoy = computed(() => textoGestionadaHoy(this.gestiones(), this.hoy));
  /** Gestiones que otros guardaron mientras la tengo abierta (franja azul; el historial se actualiza solo). */
  protected readonly novedades = signal<GestionAjena[]>([]);
  protected readonly textoNovedades = computed(() => textoNovedades(this.novedades()));
  /** Lo mismo, pero al dar Guardar sin haberlas visto: pide decidir antes de guardar. */
  protected readonly conflicto = signal<GestionAjena[] | null>(null);
  protected readonly textoConflicto = computed(() => textoConflicto(this.conflicto() ?? []));
  /** Cuenta abierta y desde cuándo (hora del SERVIDOR, para comparar con las gestiones de otros). */
  private idAbierta: number | null = null;
  private abiertaDesde: string | null = null;

  /** Marca "la tengo abierta", guarda desde cuándo y avisa si alguien más la tiene. */
  private async marcarPresencia(idCuenta: number): Promise<void> {
    try {
      const p = await this.servicio.presencia(idCuenta, null);
      if (this.cuenta()?.idCuenta !== idCuenta) {
        // La cerró mientras respondía: que a los demás no les aparezca en uso.
        void this.servicio.liberar(idCuenta).catch(() => undefined);
        return;
      }
      this.idAbierta = idCuenta;
      this.abiertaDesde = p.ahora;
      this.novedades.set([]);
      this.enUsoPor.set(p.abierta);
      if (p.abierta.length) this.avisos.aviso(textoEnUso(p.abierta), 7000, 'Cuenta en uso');
    } catch {
      /* si falla, la pantalla sigue funcionando; solo no hay aviso */
    }
  }

  private async latir(): Promise<void> {
    const id = this.idAbierta;
    const desde = this.abiertaDesde;
    if (!id) return;
    try {
      const p = await this.servicio.presencia(id, desde, true);
      // Si mientras respondía cambió de cuenta o ya vio lo nuevo, esta respuesta ya no aplica.
      if (this.idAbierta !== id || this.abiertaDesde !== desde) return;
      this.enUsoPor.set(p.abierta);
      if (p.gestionesDesde.length > this.novedades().length) await this.actualizarHistorial(id, desde);
      if (this.idAbierta !== id || this.abiertaDesde !== desde) return;
      this.novedades.set(p.gestionesDesde);
    } catch {
      /* sin red: el siguiente latido lo intenta otra vez */
    }
  }

  /**
   * Otro la acaba de gestionar: se actualizan solos historial, promesas, teléfonos y cuenta, SIN tocar la captura
   * ni mostrar "cargando" (pedido del usuario, 02/12/2026). Si falla, lo reintenta el siguiente latido.
   */
  private async actualizarHistorial(idCuenta: number, desde: string | null): Promise<void> {
    const [cuenta, telefonos, gestiones, promesas] = await Promise.all([
      this.servicio.cuenta(idCuenta, true),
      this.servicio.telefonos(idCuenta, true),
      this.servicio.gestiones(idCuenta, true),
      this.servicio.promesas(idCuenta, true),
    ]);
    if (this.idAbierta !== idCuenta || this.abiertaDesde !== desde) return; // ya cambió de cuenta
    this.cuenta.set(cuenta);
    this.telefonos.set(telefonos);
    this.gestiones.set(gestiones);
    this.promesas.set(promesas);
  }

  /** "Enterado" / "Ver lo nuevo": recarga la cuenta SIN borrar la captura y ya no pregunta al guardar. */
  protected async verLoNuevo(): Promise<void> {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    try {
      // La hora se toma ANTES de recargar: lo que otro guarde mientras recarga se avisa en el siguiente latido.
      const p = await this.servicio.presencia(cuenta.idCuenta, null);
      if (this.cuenta()?.idCuenta !== cuenta.idCuenta) return; // la cerró mientras respondía
      if (!(await this.cargarDatos(cuenta.idCuenta))) return; // no se pudo: el aviso se queda
      this.abiertaDesde = p.ahora;
      this.enUsoPor.set(p.abierta);
      this.novedades.set([]);
      this.conflicto.set(null);
    } catch {
      /* sin conexión: ya se avisó y la franja se queda para intentarlo otra vez */
    }
  }

  protected guardarDeTodosModos(): void {
    this.conflicto.set(null);
    void this.guardar(true);
  }

  // ================= Cuenta =================
  private async abrir(idCuenta: number): Promise<void> {
    if (this.idAbierta && this.idAbierta !== idCuenta) {
      void this.servicio.liberar(this.idAbierta).catch(() => undefined);
      this.idAbierta = null;
      this.enUsoPor.set([]);
    }
    this.novedades.set([]);
    this.conflicto.set(null);
    if (await this.cargarDatos(idCuenta)) {
      this.limpiarCaptura();
      this.tMuerto.set(0);
      void this.cargarConfiguracion().catch(() => undefined);
      // "Ya se gestionó hoy" se avisa solo con la franja azul, sin ventana (pedido del usuario, 02/12/2026).
      await this.marcarPresencia(idCuenta);
    }
  }

  /** Con una gestión a medias se pregunta antes de cerrar la cuenta o de abrir otra. null = nada por confirmar. */
  protected readonly porConfirmar = signal<'cerrar' | CuentaResumen | null>(null);
  protected readonly otraCuenta = computed(() => {
    const p = this.porConfirmar();
    return p === 'cerrar' ? null : p;
  });

  protected async seguirSinGuardar(): Promise<void> {
    const otra = this.otraCuenta();
    if (!otra) return this.cerrarCuenta(true);
    if (this.guardando() || this.cargandoCuenta()) return;
    this.porConfirmar.set(null);
    await this.abrir(otra.idCuenta);
  }

  /** X de la cuenta: deja la pantalla como al entrar. "Sin gestionar" sigue contando (pedido del usuario, 03/12/2026). */
  protected cerrarCuenta(confirmado = false): void {
    if (this.guardando() || this.cargandoCuenta()) return;
    if (this.contacto() && !confirmado) {
      this.porConfirmar.set('cerrar');
      return;
    }
    if (this.idAbierta) void this.servicio.liberar(this.idAbierta).catch(() => undefined);
    this.idAbierta = null;
    this.abiertaDesde = null;
    this.enUsoPor.set([]);
    this.novedades.set([]);
    this.conflicto.set(null);
    this.limpiarCaptura();
    this.escribir('');
    this.cuenta.set(null);
    this.campoBuscar().nativeElement.focus();
  }

  /** Carga los datos de la cuenta (sin tocar la captura). true = se pudo. */
  private async cargarDatos(idCuenta: number): Promise<boolean> {
    this.cargandoCuenta.set(true);
    try {
      const [cuenta, datos, telefonos, gestiones, promesas, domicilios] = await Promise.all([
        this.servicio.cuenta(idCuenta),
        this.servicio.datosCampana(idCuenta),
        this.servicio.telefonos(idCuenta),
        this.servicio.gestiones(idCuenta),
        this.servicio.promesas(idCuenta),
        this.servicio.demograficos(idCuenta),
      ]);
      this.cuenta.set(cuenta);
      this.datosCampana.set(datos);
      this.telefonos.set(telefonos);
      this.gestiones.set(gestiones);
      this.promesas.set(promesas);
      this.domicilios.set(domicilios);
      // Estas listas no detienen la pantalla si fallan.
      this.servicio.pagosReportados(idCuenta).then((p) => this.pagosReportados.set(p)).catch(() => this.pagosReportados.set([]));
      this.herramientas.agenda(idCuenta).then((a) => this.agenda.set(proximas(a, new Date()))).catch(() => this.agenda.set([]));
      this.herramientas.negociaciones(idCuenta).then((n) => this.negociaciones.set(n)).catch(() => this.negociaciones.set([]));
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo abrir la cuenta.'));
      return false;
    } finally {
      this.cargandoCuenta.set(false);
    }
  }

  protected elegirTelefono(t: TelefonoResumen): void {
    if (this.idTelefono() !== t.idTelefono) this.tLlamada.set(0);
    this.idTelefono.set(t.idTelefono);
    this.error.set('');
  }

  /** Agrega un teléfono o, con uno de la lista, cambia de quién es. La ventana es la que guarda. */
  protected abrirTelefono(telefono: TelefonoResumen | null = null): void {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    this.dialogo
      .open<TelefonoDialogo, DatosTelefono, string>(TelefonoDialogo, {
        data: { idCuenta: cuenta.idCuenta, telefono },
        width: '460px',
        maxWidth: '95vw',
        disableClose: true,
      })
      .afterClosed()
      .subscribe((numero) => {
        if (numero) void this.recargarTelefonos(cuenta.idCuenta, telefono ? null : numero);
      });
  }

  /** @param nuevo número recién agregado; null = solo se editó uno. */
  private async recargarTelefonos(idCuenta: number, nuevo: string | null): Promise<void> {
    try {
      const telefonos = await this.servicio.telefonos(idCuenta);
      if (this.cuenta()?.idCuenta !== idCuenta) return;
      this.telefonos.set(telefonos);
      // Si ya está en una llamada, la gestión se queda con el número que marcó.
      const t = telefonos.find((x) => x.numero === nuevo && x.activo);
      if (t && !this.idTelefono()) this.elegirTelefono(t);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'Se guardó, pero no se pudo actualizar la lista de teléfonos.'));
    }
  }

  /** Agrega un domicilio o edita el elegido (domicilio y correo). La ventana es la que guarda. */
  protected abrirDomicilio(domicilio: DemograficoResumen | null = null): void {
    const idCuenta = this.cuenta()?.idCuenta;
    if (!idCuenta) return;
    this.dialogo
      .open<DomicilioDialogo, DatosDomicilio, boolean>(DomicilioDialogo, {
        data: { idCuenta, domicilio },
        width: '560px',
        maxWidth: '95vw',
        disableClose: true,
      })
      .afterClosed()
      .subscribe(async (guardado) => {
        if (!guardado) return;
        try {
          const domicilios = await this.servicio.demograficos(idCuenta);
          if (this.cuenta()?.idCuenta === idCuenta) this.domicilios.set(domicilios);
        } catch (e) {
          this.avisos.error(this.mensaje(e, 'Se guardó, pero no se pudo actualizar la lista de domicilios.'));
        }
      });
  }

  // ================= Cancelar promesa (07/12/2026) =================
  /** Activa = pendiente con fecha de hoy en adelante (las únicas que el gestor puede cancelar). */
  protected esActiva(p: PromesaResumen): boolean {
    return p.estatus === 'PENDIENTE' && p.fechaPromesa.slice(0, 10) >= this.hoy;
  }

  /** Sin el permiso "promesas" pide la clave de quien lo tenga. Al cancelar refresca SOLO promesas y negociaciones. */
  protected cancelarPromesa(p: PromesaResumen): void {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    const datos: DatosCancelarPromesa = {
      idCuenta: cuenta.idCuenta,
      cliente: cuenta.nombreCliente || cuenta.numeroCuenta,
      promesa: p,
      pedirClave: !this.sesion.tienePermiso('promesas'),
    };
    this.dialogo
      .open<CancelarPromesaDialogo, DatosCancelarPromesa, ResultadoCancelacion>(CancelarPromesaDialogo, {
        data: datos,
        width: '560px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        disableClose: true,
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        const quien = r.autorizo ? ` Autorizó ${r.autorizo}.` : '';
        this.avisos.exito(`${p.numeroPagosNegociacion ? 'Negociación cancelada' : 'Promesa cancelada'}.${quien}`, 5000);
        void this.refrescarPromesas(cuenta.idCuenta);
      });
  }

  private async refrescarPromesas(idCuenta: number): Promise<void> {
    try {
      const [promesas, negociaciones] = await Promise.all([
        this.servicio.promesas(idCuenta, true),
        this.herramientas.negociaciones(idCuenta),
      ]);
      if (this.cuenta()?.idCuenta !== idCuenta) return; // ya cambió de cuenta
      this.promesas.set(promesas);
      this.negociaciones.set(negociaciones);
    } catch {
      /* el siguiente latido lo vuelve a traer */
    }
  }

  // ================= Anular gestión (07/12/2026, script 67) =================
  /** Solo las guardadas hoy y no anuladas (la base lo vuelve a revisar). */
  protected sePuedeAnular(g: GestionResumen): boolean {
    return !g.fechaAnulacion && (g.fechaRegistro ?? g.fechaInicio).slice(0, 10) === this.hoy;
  }

  /** Sin el permiso "gestion-anular" pide la clave de quien lo tenga. Al anular refresca el historial sin tocar la captura. */
  protected anularGestion(g: GestionResumen): void {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    const datos: DatosAnularGestion = {
      idCuenta: cuenta.idCuenta,
      cliente: cuenta.nombreCliente || cuenta.numeroCuenta,
      gestion: g,
      tienePromesa: this.promesas().some((p) => p.idGestion === g.idGestion && p.estatus === 'PENDIENTE'),
      pedirClave: !this.sesion.tienePermiso('gestion-anular'),
    };
    this.dialogo
      .open<AnularGestionDialogo, DatosAnularGestion, ResultadoAnulacion>(AnularGestionDialogo, {
        data: datos,
        width: '560px',
        maxWidth: '95vw',
        maxHeight: '90vh',
        disableClose: true,
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        const promesa = r.promesasCanceladas > 0 ? ' Su promesa se canceló.' : '';
        const quien = r.autorizo ? ` Autorizó ${r.autorizo}.` : '';
        this.avisos.exito(`Gestión anulada.${promesa}${quien} Registra la gestión correcta.`, 6000);
        void this.refrescarTrasAnular(cuenta.idCuenta);
      });
  }

  /** Lo que cambia al anular: historial, promesas, negociaciones, pagos, intentos del teléfono y productividad. */
  private async refrescarTrasAnular(idCuenta: number): Promise<void> {
    try {
      const [telefonos, gestiones, promesas, negociaciones, pagos] = await Promise.all([
        this.servicio.telefonos(idCuenta, true),
        this.servicio.gestiones(idCuenta, true),
        this.servicio.promesas(idCuenta, true),
        this.herramientas.negociaciones(idCuenta),
        this.servicio.pagosReportados(idCuenta),
      ]);
      if (this.cuenta()?.idCuenta !== idCuenta) return; // ya cambió de cuenta
      this.telefonos.set(telefonos);
      this.gestiones.set(gestiones);
      this.promesas.set(promesas);
      this.negociaciones.set(negociaciones);
      this.pagosReportados.set(pagos);
      this.productividad.set(await this.servicio.productividad());
    } catch {
      /* el siguiente latido lo vuelve a traer */
    }
  }

  // ================= Negociar =================
  /** Con la cuenta ya abierta: simula descuento y pagos, y los pasa a la captura como promesa. */
  protected negociar(): void {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    // Si ya eligió una opción que se negocia (p. ej. la de un tercero que se responsabiliza), se respeta.
    const seNegocia = (t: TipoGestion | null) => capturaDe(t?.regla) === 'NEGOCIAR';
    const elegido = this.resultado();
    const tipo = seNegocia(elegido) ? elegido : this.tipos().find(seNegocia);
    const sinCupo = this.sinCupo();
    const datos: DatosNegociar = {
      numeroCuenta: cuenta.numeroCuenta,
      cliente: cuenta.nombreCliente || 'Sin nombre',
      saldo: cuenta.saldo,
      hoy: this.hoy,
      maxPromesa: this.maxPromesa(),
      reglas: this.reglas(),
      regla: tipo?.regla ?? REGLA_ABIERTA,
      impedimento: sinCupo
        ? `Solo para hacer cuentas: ${sinCupo}.`
        : tipo
          ? ''
          : 'Solo para hacer cuentas: esta campaña no tiene una promesa que se negocie.',
      plan: this.negociacion(),
    };
    this.dialogo
      .open<NegociarDialogo, DatosNegociar, Plan>(NegociarDialogo, { data: datos, width: '560px', maxWidth: '95vw', disableClose: true, autoFocus: 'input' })
      .afterClosed()
      .subscribe((plan) => {
        if (!plan || !tipo || this.cuenta()?.idCuenta !== cuenta.idCuenta) return;
        this.contacto.set('si');
        this.camino.set(rutaDe(tipo, this.tipos()).map((t) => t.idTipoGestion));
        this.negociacion.set(plan);
        this.monto.set(plan.pagos[0].monto);
        this.fechaPromesa.set(plan.pagos[0].fecha);
        this.error.set('');
      });
  }

  protected quitarNegociacion(): void {
    this.negociacion.set(null);
    this.monto.set(null);
    this.fechaPromesa.set('');
  }

  // ================= Captura =================
  protected elegirContacto(c: Contacto): void {
    if (!this.idTelefono()) {
      this.error.set('Primero elige el teléfono que marcaste.');
      return;
    }
    this.contacto.set(c);
    this.camino.set([]);
    this.alCambiarRuta();
  }

  /** Elige una opción de un nivel (0 = el primero) y borra lo de abajo. Volver a dar clic en la misma no borra nada. */
  protected elegirOpcion(nivel: number, t: TipoGestion): void {
    if (this.camino()[nivel] === t.idTipoGestion) return;
    this.camino.update((r) => [...r.slice(0, nivel), t.idTipoGestion]);
    this.alCambiarRuta();
  }

  private alCambiarRuta(): void {
    this.limpiarPago();
    this.comentarioEditado.set(null);
    this.error.set('');
  }

  protected contestar(etiqueta: string, valor: unknown): void {
    this.respuestas.update((r) => ({ ...r, [etiqueta]: valor == null ? '' : String(valor) }));
  }

  /** Deja la promesa, el pago y las preguntas como los pide la opción elegida. */
  private limpiarPago(): void {
    const saldo = this.cuenta()?.saldo ?? 0;
    const regla = this.regla();
    this.negociacion.set(null);
    this.monto.set(this.captura() === 'SALDO' && saldo > 0 ? saldo : null);
    this.inicial.set(null);
    this.montoPago.set(null);
    this.numeroPagos.set(regla && regla.pagosMinimo === regla.pagosMaximo ? regla.pagosMaximo : null);
    this.frecuencia.set((this.frecuencias().find((f) => f.valor === 'MENSUAL') ?? this.frecuencias()[0])?.valor ?? 'MENSUAL');
    this.fechaPromesa.set('');
    this.respuestas.set({});
    this.fechaPago.set('');
    this.lugar.set('');
    this.razonMora.set('');
    this.fuenteIngreso.set('');
  }

  protected escribirComentario(valor: string): void {
    this.comentarioEditado.set(valor);
  }

  /** Ctrl+Enter guarda desde cualquier campo de la captura. */
  protected teclas(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void this.guardar();
    }
  }

  protected cancelar(): void {
    this.limpiarCaptura();
  }

  private limpiarCaptura(): void {
    this.porConfirmar.set(null);
    this.idTelefono.set(null);
    this.contacto.set(null);
    this.camino.set([]);
    this.limpiarPago();
    this.comentarioEditado.set(null);
    this.proxFecha.set('');
    this.proxHora.set('');
    this.entrante.set(false);
    this.error.set('');
    this.tLlamada.set(0);
    this.tEscritura.set(0);
  }

  /** @param confirmado true = ya vio que otros la gestionaron y decidió guardar de todos modos. */
  /** ROOT no es empleado: ve las cuentas, pero no guarda gestiones (cada gestión dice quién la hizo). */
  protected readonly soloVer = computed(() => this.sesion.esRoot());

  protected async guardar(confirmado = false): Promise<void> {
    const cuenta = this.cuenta();
    if (!cuenta || this.guardando()) return;
    if (this.soloVer()) return this.error.set('ROOT no es empleado: puede ver las cuentas, pero gestionar lo hace un usuario de empleado.');
    const tel = this.telefonoElegido();
    if (!tel) return this.error.set('Elige el teléfono que marcaste.');
    if (!this.contacto()) return this.error.set('Indica si tuviste contacto.');
    const opcion = this.resultado();
    if (!opcion) {
      const ultima = this.elegidas().at(-1);
      return this.error.set(ultima ? `Elige una opción de ${nombreBonito(ultima.nombre)}.` : 'Elige qué pasó en la llamada.');
    }
    if (this.esPago()) {
      const errorR = errorPago(this.monto(), this.fechaPago(), this.lugar(), this.hoy, this.minFechaPago);
      if (errorR) return this.error.set(errorR);
    }
    if (this.esPromesa()) {
      const regla = this.regla()!;
      if (this.sinCupo()) return this.error.set(`La cuenta ${this.sinCupo()}. Elige otra opción.`);
      if (this.captura() === 'NEGOCIAR' && !this.negociacion()) return this.error.set('Calcula los pagos para saber cuánto va a pagar.');
      const fijos = this.captura() === 'FIJOS' ? this.pagosFijos() : null;
      if (typeof fijos === 'string') return this.error.set(fijos);
      if (fijos && this.reglas().promesaTopeSaldo && (cuenta.saldo ?? 0) > 0 && fijos.final > cuenta.saldo!)
        return this.error.set(`Los pagos suman ${dinero(fijos.final)} y el cliente debe ${dinero(cuenta.saldo!)}.`);
      const errorP = errorPromesa(
        this.montoPromesa(),
        this.fechaPromesa(),
        this.hoy,
        this.maxPromesa(),
        this.reglas(),
        cuenta.saldo ?? null,
      );
      if (errorP) return this.error.set(errorP);
      if (regla.lugarPago === 'OBLIGATORIO' && !this.lugar()) return this.error.set('Elige dónde va a pagar.');
      if (regla.razonMora === 'OBLIGATORIO' && !this.razonMora()) return this.error.set('Elige la razón de mora.');
      if (regla.fuenteIngreso === 'OBLIGATORIO' && !this.fuenteIngreso()) return this.error.set('Elige la fuente de ingreso.');
    }
    const errorC = errorRespuestas(this.campos(), this.respuestas());
    if (errorC) return this.error.set(errorC);
    if (this.proxFecha() && !this.proxHora()) return this.error.set('Captura la hora de la siguiente llamada.');
    // Se revisa ANTES de guardar: si no, la gestión se guardaba y luego la agenda fallaba ("ya pasaron"), el gestor
    // veía un error, creía que no se guardó y la capturaba otra vez (gestión duplicada).
    if (this.proxFecha() && new Date(`${this.proxFecha()}T${this.proxHora()}:00`).getTime() <= Date.now())
      return this.error.set('La siguiente llamada debe ser en una fecha y hora que todavía no pasan.');

    // Desde aquí ya "está guardando": un segundo clic (doble clic) no entra. Antes se marcaba DESPUÉS de revisar la
    // presencia (que espera al servidor) y en ese hueco el doble clic guardaba la gestión dos veces (14/12/2026).
    this.guardando.set(true);

    // Justo antes de guardar: ¿alguien más la gestionó mientras yo la tenía abierta?
    if (!confirmado && this.idAbierta === cuenta.idCuenta && this.abiertaDesde) {
      try {
        const p = await this.servicio.presencia(cuenta.idCuenta, this.abiertaDesde);
        if (this.cuenta()?.idCuenta !== cuenta.idCuenta) {
          this.guardando.set(false);
          return; // la cerró sin guardar mientras respondía
        }
        this.enUsoPor.set(p.abierta);
        if (p.gestionesDesde.length) {
          this.conflicto.set(p.gestionesDesde);
          this.guardando.set(false);
          return;
        }
      } catch {
        /* si no se pudo revisar, se guarda normal (la promesa duplicada la sigue bloqueando el servidor) */
      }
    }
    this.conflicto.set(null);

    this.error.set('');
    const plan = this.esPromesa() ? this.plan() : null;
    try {
      // ¿Cambiaron la opción en Configuración mientras capturaba? Se revisa antes, para no guardar la gestión sin su promesa.
      if (this.esPromesa()) {
        const tipos = await this.servicio.tipos();
        const actual = tipos.find((t) => t.idTipoGestion === opcion.idTipoGestion);
        if (JSON.stringify(actual) !== JSON.stringify(opcion) || tipos.some((t) => t.idPadre === opcion.idTipoGestion)) {
          this.arbol.set(tipos);
          this.camino.set([]);
          this.limpiarPago();
          this.error.set(`Cambiaron “${nombreBonito(opcion.nombre)}” en Configuración. Elige otra vez qué pasó.`);
          return;
        }
      }
      // La carga del día pudo cambiar el saldo con la cuenta abierta: se revisa ANTES de guardar la gestión.
      const esperado = this.captura() === 'SALDO' ? this.monto() : (this.negociacion()?.saldo ?? null);
      if (this.esPromesa() && esperado !== null) {
        const actual = await this.servicio.cuenta(cuenta.idCuenta);
        if ((actual.saldo ?? 0) > 0 && actual.saldo !== esperado) {
          this.cuenta.set(actual);
          this.limpiarPago();
          this.error.set('El saldo de la cuenta cambió. Captura otra vez la promesa.');
          return;
        }
      }
      const r = await this.servicio.registrarGestion({
        idCuenta: cuenta.idCuenta,
        idTipoGestion: opcion.idTipoGestion,
        respuestas: this.campos()
          .map(({ etiqueta }) => ({ etiqueta, valor: (this.respuestas()[etiqueta] ?? '').trim() }))
          .filter((r) => r.valor),
        comentario: this.comentario() || null,
        idTelefono: tel.idTelefono,
        telefonoMarcado: tel.numero,
        inbound: this.entrante(),
        tiempoLlamadaSegundos: this.tLlamada(),
        tiempoEscrituraSegundos: this.tEscritura(),
        tiempoMuertoSegundos: this.tMuerto(),
        pago: this.esPago() ? { monto: this.monto()!, fecha: this.fechaPago(), medioPago: this.lugar() } : null,
      });
      if (this.esPromesa()) {
        await this.servicio.registrarPromesa({
          idCuenta: cuenta.idCuenta,
          idGestion: r.id,
          monto: this.montoPromesa()!,
          fechaPromesa: this.fechaPromesa(),
          lugarPago: this.lugar() || null,
          razonMora: this.razonMora() || null,
          fuenteIngreso: this.fuenteIngreso() || null,
          idTipoGestion: opcion.idTipoGestion,
          negociacion: plan
            ? { saldo: plan.saldo, porcentajeDescuento: plan.descuento, frecuencia: plan.frecuencia, pagos: plan.pagos }
            : null,
        });
      }
      if (this.proxFecha()) {
        await this.herramientas.registrarAgenda({
          idCuenta: cuenta.idCuenta,
          fechaHora: `${this.proxFecha()}T${this.proxHora()}:00`,
          telefono: tel.numero,
          asunto: 'Siguiente gestión',
        });
      }
      void this.cargarProductividad();
      this.avisos.exito('Gestión guardada.', 2500);
      await this.abrir(cuenta.idCuenta);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar la gestión.'));
    } finally {
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, defecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? defecto) : defecto;
  }
}
