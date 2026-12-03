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
  PromesaResumen,
  TelefonoResumen,
  GestionAjena,
  ReglasCampana,
  TipoGestion,
  UsoCuenta,
} from '../../core/gestion/gestion.models';
import { GestionService } from '../../core/gestion/gestion.service';
import { AgendaResumen, NegociacionResumen, NotaResumen, TipoReceso } from '../../core/herramientas/herramientas.models';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { RecesoService } from '../../core/herramientas/receso.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import {
  Contacto,
  errorPromesa,
  textoConflicto,
  textoGestionadaHoy,
  textoEnUso,
  textoNovedades,
  pidePromesa,
  comentarioAutomatico,
  dinero,
  fechaCorta,
  fechaLocal,
  mmss,
  nombreBonito,
  resultadosPara,
  telefonoBonito,
  valorDato,
} from './gestion-reglas';
import { Bienvenida } from '../../shared/bienvenida/bienvenida';
import { Plan, textoPlan } from './negociacion-reglas';
import { DatosNegociar, NegociarDialogo } from './negociar-dialogo';

type Pestana = 'gestiones' | 'promesas' | 'negociaciones' | 'agenda' | 'domicilios' | 'notas';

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
  protected readonly reglas = signal<ReglasCampana>({ promesaDiasMaximo: 30, promesaTopeSaldo: false, montoMinimo: 0.5 });
  protected readonly maxPromesa = computed(() =>
    fechaLocal(new Date(Date.now() + this.reglas().promesaDiasMaximo * 86_400_000)),
  );
  protected readonly dinero = dinero;
  protected readonly fechaCorta = fechaCorta;
  protected readonly telefonoBonito = telefonoBonito;
  protected readonly valorDato = valorDato;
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
  protected readonly notas = signal<NotaResumen[]>([]);
  protected readonly negociaciones = signal<NegociacionResumen[]>([]);
  protected readonly cargandoCuenta = signal(false);
  protected readonly ultimaGestion = computed(() => this.gestiones()[0] ?? null);
  /** Promesa ACTIVA (pendiente con fecha de hoy en adelante): solo puede haber una por cuenta, como BABEL. */
  protected readonly promesaActiva = computed(
    () =>
      this.promesas()
        .filter((p) => p.estatus === 'PENDIENTE' && p.fechaPromesa.slice(0, 10) >= this.hoy)
        .sort((a, b) => a.fechaPromesa.localeCompare(b.fechaPromesa))[0] ?? null,
  );
  protected readonly pestana = signal<Pestana>('gestiones');

  // ---------- Teléfono nuevo ----------
  protected readonly agregandoTelefono = signal(false);
  protected readonly telefonoNuevo = signal('');

  // ---------- Captura de la gestión ----------
  protected readonly tipos = signal<TipoGestion[]>([]);
  protected readonly idTelefono = signal<number | null>(null);
  protected readonly entrante = signal(false);
  protected readonly contacto = signal<Contacto | null>(null);
  protected readonly idTipo = signal<number | null>(null);
  protected readonly monto = signal<number | null>(null);
  protected readonly fechaPromesa = signal('');
  protected readonly lugar = signal('');
  /** Negociación hecha en la ventana Negociar: su primer pago es la promesa. Se guarda con la gestión. */
  protected readonly negociacion = signal<Plan | null>(null);
  protected readonly textoPlan = textoPlan;
  protected readonly puedeNegociar = computed(() => this.sesion.tienePermiso('herramientas-calculadora'));
  protected readonly razonMora = signal('');
  protected readonly fuenteIngreso = signal('');
  protected readonly comentarioEditado = signal<string | null>(null);
  protected readonly proxFecha = signal('');
  protected readonly proxHora = signal('');
  protected readonly guardando = signal(false);
  protected readonly error = signal('');

  protected readonly opciones = computed(() => resultadosPara(this.contacto(), this.tipos()));
  protected readonly esPromesa = computed(() => pidePromesa(this.tipos().find((t) => t.idTipoGestion === this.idTipo())));
  /** Cómo quedará calificado el teléfono al guardar (lo decide el resultado, como BABEL). */
  protected readonly calificacionResultado = computed(
    () => this.tipos().find((t) => t.idTipoGestion === this.idTipo())?.calificacion ?? null,
  );
  protected readonly telefonoElegido = computed(() => this.telefonos().find((t) => t.idTelefono === this.idTelefono()) ?? null);
  protected readonly comentarioSugerido = computed(() =>
    comentarioAutomatico({
      contacto: this.contacto(),
      resultado: this.tipos().find((t) => t.idTipoGestion === this.idTipo())?.nombre ?? null,
      esPromesa: this.esPromesa(),
      monto: this.monto(),
      fecha: this.fechaPromesa(),
      lugar: this.lugar(),
      razonMora: this.razonMora(),
      negociacion: this.negociacion() ? textoPlan(this.negociacion()!) : '',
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
      const [tipos, opciones, reglas] = await Promise.all([
        this.servicio.tipos(),
        this.servicio.opciones(),
        this.servicio.reglas().catch(() => null),
      ]);
      if (reglas) this.reglas.set(reglas);
      this.tipos.set(tipos);
      this.opcionesGestion.set(opciones);
      void this.cargarProductividad();
      const id = Number(this.ruta.snapshot.queryParamMap.get('id'));
      if (id > 0) await this.abrir(id);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar Gestión.'));
    }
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
      // "Ya se gestionó hoy" se avisa solo con la franja azul, sin ventana (pedido del usuario, 02/12/2026).
      await this.marcarPresencia(idCuenta);
    }
  }

  /** Pregunta antes de cerrar la cuenta con una gestión a medias. */
  protected readonly confirmandoCierre = signal(false);

  /** X de la cuenta: deja la pantalla como al entrar. "Sin gestionar" sigue contando (pedido del usuario, 03/12/2026). */
  protected cerrarCuenta(confirmado = false): void {
    if (this.guardando() || this.cargandoCuenta()) return;
    if (this.contacto() && !confirmado) {
      this.confirmandoCierre.set(true);
      return;
    }
    if (this.idAbierta) void this.servicio.liberar(this.idAbierta).catch(() => undefined);
    this.idAbierta = null;
    this.abiertaDesde = null;
    this.enUsoPor.set([]);
    this.novedades.set([]);
    this.conflicto.set(null);
    this.limpiarCaptura();
    this.agregandoTelefono.set(false);
    this.telefonoNuevo.set('');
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
      // Agenda y notas no detienen la pantalla si fallan (son de Herramientas).
      this.herramientas.agenda(idCuenta).then((a) => this.agenda.set(a)).catch(() => this.agenda.set([]));
      this.herramientas.negociaciones(idCuenta).then((n) => this.negociaciones.set(n)).catch(() => this.negociaciones.set([]));
      this.herramientas.notas(idCuenta).then((n) => this.notas.set(n)).catch(() => this.notas.set([]));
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

  protected async guardarTelefono(): Promise<void> {
    const cuenta = this.cuenta();
    const numero = this.telefonoNuevo().replace(/\D/g, '');
    if (!cuenta) return;
    if (numero.length !== 10) {
      this.avisos.aviso('El teléfono debe tener 10 dígitos.');
      return;
    }
    try {
      await this.servicio.registrarTelefono(cuenta.idCuenta, { numero, origen: 'GESTOR' });
      this.telefonos.set(await this.servicio.telefonos(cuenta.idCuenta));
      const nuevo = this.telefonos().find((t) => t.numero === numero);
      if (nuevo) this.elegirTelefono(nuevo);
      this.telefonoNuevo.set('');
      this.agregandoTelefono.set(false);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo agregar el teléfono.'));
    }
  }

  // ================= Negociar =================
  /** Con la cuenta ya abierta: simula descuento y pagos, y los pasa a la captura como promesa. */
  protected negociar(): void {
    const cuenta = this.cuenta();
    if (!cuenta) return;
    const tipo = resultadosPara('titular', this.tipos()).find(pidePromesa);
    const activa = this.promesaActiva();
    const datos: DatosNegociar = {
      numeroCuenta: cuenta.numeroCuenta,
      cliente: cuenta.nombreCliente || 'Sin nombre',
      saldo: cuenta.saldo,
      hoy: this.hoy,
      maxPromesa: this.maxPromesa(),
      reglas: this.reglas(),
      impedimento: activa
        ? `Solo para hacer cuentas: ya tiene una promesa activa por ${dinero(activa.monto)} para el ${fechaCorta(activa.fechaPromesa)}.`
        : tipo
          ? ''
          : 'Solo para hacer cuentas: esta campaña no tiene un resultado de promesa de pago.',
      plan: this.negociacion(),
    };
    this.dialogo
      .open<NegociarDialogo, DatosNegociar, Plan>(NegociarDialogo, { data: datos, width: '560px', maxWidth: '95vw', disableClose: true, autoFocus: 'input' })
      .afterClosed()
      .subscribe((plan) => {
        if (!plan || !tipo || this.cuenta()?.idCuenta !== cuenta.idCuenta) return;
        this.contacto.set('titular');
        this.idTipo.set(tipo.idTipoGestion);
        this.negociacion.set(plan);
        this.monto.set(plan.pagos[0].monto);
        this.fechaPromesa.set(plan.pagos[0].fecha);
        this.error.set('');
      });
  }

  protected quitarNegociacion(): void {
    if (!this.negociacion()) return;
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
    this.idTipo.set(null);
    this.quitarNegociacion();
    this.comentarioEditado.set(null);
    this.error.set('');
  }

  protected elegirResultado(t: TipoGestion): void {
    this.idTipo.set(t.idTipoGestion);
    if (!pidePromesa(t)) this.quitarNegociacion();
    this.comentarioEditado.set(null);
    this.error.set('');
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
    this.confirmandoCierre.set(false);
    this.idTelefono.set(null);
    this.contacto.set(null);
    this.idTipo.set(null);
    this.monto.set(null);
    this.fechaPromesa.set('');
    this.lugar.set('');
    this.negociacion.set(null);
    this.razonMora.set('');
    this.fuenteIngreso.set('');
    this.comentarioEditado.set(null);
    this.proxFecha.set('');
    this.proxHora.set('');
    this.entrante.set(false);
    this.error.set('');
    this.tLlamada.set(0);
    this.tEscritura.set(0);
  }

  /** @param confirmado true = ya vio que otros la gestionaron y decidió guardar de todos modos. */
  protected async guardar(confirmado = false): Promise<void> {
    const cuenta = this.cuenta();
    if (!cuenta || this.guardando()) return;
    const tel = this.telefonoElegido();
    if (!tel) return this.error.set('Elige el teléfono que marcaste.');
    if (!this.contacto()) return this.error.set('Indica si tuviste contacto.');
    if (!this.idTipo()) return this.error.set('Elige qué pasó en la llamada.');
    if (this.esPromesa()) {
      const activa = this.promesaActiva();
      if (activa)
        return this.error.set(
          `La cuenta ya tiene una promesa activa por ${dinero(activa.monto)} para el ${fechaCorta(activa.fechaPromesa)}. Elige otro resultado (por ejemplo, Sin acuerdo).`,
        );
      const errorP = errorPromesa(
        this.monto(),
        this.fechaPromesa(),
        this.hoy,
        this.maxPromesa(),
        this.reglas(),
        cuenta.saldo ?? null,
      );
      if (errorP) return this.error.set(errorP);
      if (!this.razonMora()) return this.error.set('Elige la razón de mora.');
    }
    if (this.proxFecha() && !this.proxHora()) return this.error.set('Captura la hora de la siguiente llamada.');

    // Justo antes de guardar: ¿alguien más la gestionó mientras yo la tenía abierta?
    if (!confirmado && this.idAbierta === cuenta.idCuenta && this.abiertaDesde) {
      try {
        const p = await this.servicio.presencia(cuenta.idCuenta, this.abiertaDesde);
        if (this.cuenta()?.idCuenta !== cuenta.idCuenta) return; // la cerró sin guardar mientras respondía
        this.enUsoPor.set(p.abierta);
        if (p.gestionesDesde.length) {
          this.conflicto.set(p.gestionesDesde);
          return;
        }
      } catch {
        /* si no se pudo revisar, se guarda normal (la promesa duplicada la sigue bloqueando el servidor) */
      }
    }
    this.conflicto.set(null);

    this.guardando.set(true);
    this.error.set('');
    const plan = this.esPromesa() ? this.negociacion() : null;
    try {
      // La carga del día pudo cambiar el saldo con la cuenta abierta: se revisa ANTES de guardar la gestión.
      if (plan) {
        const actual = await this.servicio.cuenta(cuenta.idCuenta);
        if ((actual.saldo ?? 0) > 0 && actual.saldo !== plan.saldo) {
          this.cuenta.set(actual);
          this.quitarNegociacion();
          this.error.set('El saldo de la cuenta cambió. Haz otra vez la negociación.');
          return;
        }
      }
      const r = await this.servicio.registrarGestion({
        idCuenta: cuenta.idCuenta,
        idTipoGestion: this.idTipo()!,
        comentario: this.comentario() || null,
        idTelefono: tel.idTelefono,
        telefonoMarcado: tel.numero,
        inbound: this.entrante(),
        tiempoLlamadaSegundos: this.tLlamada(),
        tiempoEscrituraSegundos: this.tEscritura(),
        tiempoMuertoSegundos: this.tMuerto(),
      });
      if (this.esPromesa()) {
        await this.servicio.registrarPromesa({
          idCuenta: cuenta.idCuenta,
          idGestion: r.id,
          monto: this.monto()!,
          fechaPromesa: this.fechaPromesa(),
          lugarPago: this.lugar() || null,
          razonMora: this.razonMora() || null,
          fuenteIngreso: this.fuenteIngreso() || null,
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
