import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { Component, DestroyRef, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { PAGINADOR_EN_ESPANOL, Paginacion, TAMANOS_PAGINA } from '../../shared/paginacion/paginacion';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { AjustesPrevios, ajustesPrevios } from './acceso-reglas';
import { OpcionPermiso, PerfilOpcion, PermisosEmpleado, PermisosService } from '../../core/permisos/permisos.service';
import { exportarExcel, fechaExcel, marcaArchivo } from '../../shared/exportar/excel';
import { MatTableModule } from '@angular/material/table';
import { Catalogos } from '../../core/catalogos/catalogos.models';
import { CatalogosService } from '../../core/catalogos/catalogos.service';
import { EmpleadosService } from '../../core/empleados/empleados.service';
import { CampanaEmpleado, EmpleadoResumen } from '../../core/empleados/empleados.models';
import { CarterasService } from '../../core/carteras/carteras.service';
import { Cartera } from '../../core/catalogos/catalogos.models';
import { HORA_ENTRADA_DEFECTO, HORA_SALIDA_DEFECTO, aServidor, evaluarHorario } from '../../core/empleados/horario';
import { SesionService } from '../../core/sesion/sesion.service';
import { EJEMPLOS_NOMBRE, normalizarNombre, soloLetras } from '../../core/empleados/nombre';

/** Minúsculas y sin acentos, para buscar sin importar cómo se escriba. */
function normalizar(texto: string): string {
  return (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Todo lo que se puede buscar de un empleado, ya normalizado (se calcula una vez por renglón). */
const cacheBuscable = new WeakMap<EmpleadoResumen, string>();
function textoBuscable(e: EmpleadoResumen): string {
  let t = cacheBuscable.get(e);
  if (t === undefined) {
    t = normalizar([e.nombreCompleto, e.usuario, e.puesto, e.departamento, e.cartera].filter(Boolean).join(' '));
    cacheBuscable.set(e, t);
  }
  return t;
}

/**
 * Pantalla "Consulta Empleados" (equivale a FRM_CONSULTAEMPLEADOS de BABEL ADMINISTRATIVO)
 * + Editar empleado (NUEVO: BABEL nunca tuvo edición): nombre, puesto, sexo y horario de acceso.
 */
@Component({
  selector: 'app-empleados',
  imports: [
    CerrarVentana,
    DecimalPipe,
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatChipsModule,
    MatDialogModule,
    MatPaginatorModule,
    MatTooltipModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTableModule,
  ],
  providers: [PAGINADOR_EN_ESPANOL],
  templateUrl: './empleados.html',
  styleUrl: './empleados.css',
})
export class Empleados {
  private readonly servicio = inject(EmpleadosService);
  private readonly catalogosService = inject(CatalogosService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  /** Búsqueda en tiempo real (se filtra en el navegador mientras se escribe). */
  protected readonly texto = signal('');
  /** Activos (por defecto), solo los dados de baja, o todos. */
  protected readonly estatus = signal<'activos' | 'inactivos' | 'todos'>('activos');
  /** Todos los empleados (activos e inactivos) se cargan una vez; los filtros son locales. */
  protected readonly todos = signal<EmpleadoResumen[]>([]);
  protected readonly cargando = signal(false);
  protected readonly busco = signal(false);

  protected readonly filtrados = computed(() => {
    const palabras = normalizar(this.texto()).split(/\s+/).filter(Boolean);
    const estatus = this.estatus();
    return this.todos().filter(
      (e) =>
        (estatus === 'todos' || (estatus === 'activos' ? e.activo : !e.activo)) &&
        // todas las palabras deben aparecer en algún dato (ej. "aztec supervisor")
        palabras.every((p) => textoBuscable(e).includes(p)),
    );
  });

  protected readonly pag = new Paginacion(this.filtrados);
  protected readonly tamanos = TAMANOS_PAGINA;

  private readonly dialogo = inject(MatDialog);
  private readonly plantillaEditar = viewChild.required<TemplateRef<unknown>>('dlgEditar');
  private ventana?: MatDialogRef<unknown>;

  protected readonly columnas = ['num', 'usuario', 'nombreCompleto', 'puesto', 'departamento', 'cartera', 'turno', 'fechaIngreso', 'activo', 'acciones'];

  // ---------- Exportar a Excel (exactamente lo que se ve: estatus + búsqueda) ----------
  protected readonly exportando = signal(false);

  protected async exportar(): Promise<void> {
    if (this.exportando()) return;
    this.exportando.set(true);
    try {
      const etiquetas = { activos: 'Activos', inactivos: 'Inactivos', todos: 'Todos' } as const;
      const estatus = etiquetas[this.estatus()];
      const busqueda = this.texto().trim();
      const ahora = new Date();
      await exportarExcel({
        archivo: `empleados_${estatus.toLowerCase()}_${marcaArchivo(ahora)}`,
        hoja: 'Empleados',
        titulo: `Consulta de empleados · ${estatus}`,
        detalle:
          `Filtro: ${estatus}` +
          (busqueda ? ` · Búsqueda: "${busqueda}"` : '') +
          ` · ${this.filtrados().length} empleado(s) · Generado por ${this.sesion.usuario()} el ` +
          ahora.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }),
        filas: this.filtrados(),
        columnas: [
          { titulo: 'Usuario', valor: (e) => e.usuario ?? '', ancho: 14 },
          { titulo: 'Nombre', valor: (e) => e.nombreCompleto, ancho: 36 },
          { titulo: 'Puesto', valor: (e) => e.puesto, ancho: 26 },
          { titulo: 'Departamento', valor: (e) => e.departamento, ancho: 22 },
          { titulo: 'Cartera', valor: (e) => e.cartera ?? '', ancho: 24 },
          { titulo: 'Horario', valor: (e) => this.horarioDe(e), ancho: 22 },
          { titulo: 'Ingreso', valor: (e) => fechaExcel(e.fechaIngreso), ancho: 12, formato: 'dd/mm/yyyy' },
          { titulo: 'Estatus', valor: (e) => (e.activo ? 'Activo' : 'Inactivo'), ancho: 10 },
        ],
      });
    } catch {
      this.avisos.error('No se pudo generar el archivo de Excel.');
    } finally {
      this.exportando.set(false);
    }
  }

  // ---------- Permisos en Editar ----------
  private readonly permisosService = inject(PermisosService);
  protected readonly opcionesPermiso = signal<OpcionPermiso[]>([]);
  protected readonly permisosEdicion = signal<PermisosEmpleado | null>(null);
  protected readonly cargandoPermisos = signal(false);
  protected readonly permisos = signal<string[]>([]);
  protected readonly perfiles = signal<PerfilOpcion[]>([]);
  /** Perfil elegido en Editar (0 = sin acceso). */
  protected readonly perfilEdicion = signal(0);

  /** Permisos que tiene aparte de su perfil (ajustes de antes). null = no se revisó. */
  protected readonly ajustes = signal<AjustesPrevios | null>(null);
  /** true = al guardar se quitan esos ajustes (queda solo lo del perfil). */
  private readonly limpiarAjustes = signal(false);

  /** Al cambiar el perfil quedan solo los permisos de ese perfil (se quitan ajustes de antes). */
  protected async cambiarPerfil(idPerfil: number): Promise<void> {
    this.perfilEdicion.set(idPerfil);
    try {
      this.permisos.set(idPerfil > 0 ? await this.permisosService.delPerfil(idPerfil) : []);
    } catch {
      this.permisos.set([]);
    }
    this.ajustes.set({ extras: [], quitados: [] });
  }

  protected async quitarAjustes(): Promise<void> {
    await this.cambiarPerfil(this.perfilEdicion());
    this.limpiarAjustes.set(true);
  }

  private perfilCambiado(): boolean {
    const pe = this.permisosEdicion();
    return !!pe?.puedeEditar && !pe.esRoot && (pe.idPerfil ?? 0) !== this.perfilEdicion();
  }

  // ---------- Edición ----------
  protected readonly ejemplos = EJEMPLOS_NOMBRE;
  protected readonly catalogos = signal<Catalogos | null>(null);
  protected readonly editando = signal<EmpleadoResumen | null>(null);

  /** ¿Su puesto sigue activo? Si ya se desactivó, se muestra aparte para que lo conserve. */
  protected tienePuesto(puestos: { idPuesto: number }[], idPuesto: number): boolean {
    return puestos.some((p) => p.idPuesto === idPuesto);
  }
  protected readonly guardando = signal(false);
  protected readonly errorEdicion = signal<string | null>(null);
  private readonly idCarteraSesion = computed(() => this.sesion.sesion()?.idCartera ?? 0);

  protected readonly formulario = inject(NonNullableFormBuilder).group({
    nombre: ['', [Validators.required, Validators.maxLength(100), soloLetras]],
    paterno: ['', [Validators.required, Validators.maxLength(100), soloLetras]],
    materno: ['', [Validators.required, Validators.maxLength(100), soloLetras]],
    idPuesto: [0, [Validators.min(1)]],
    idSexo: [0, [Validators.min(1)]],
    horaEntrada: [''],
    horaSalida: [''],
    noAplicaHorario: [false],
    campanas: [[] as number[]],
  });

  // ---------- Campañas en Editar ----------
  private readonly carterasService = inject(CarterasService);
  /** Campañas que ve quien edita (las únicas que puede agregar o quitar). */
  private readonly carterasVisibles = signal<Cartera[]>([]);
  /** Campañas actuales del empleado; null = cargando o no se pudieron leer (no se tocan). */
  protected readonly campanasEmpleado = signal<CampanaEmpleado[] | null>(null);
  private campanasIniciales: number[] = [];
  /** La principal solo se muestra: se cambia en Asignación de cartera (decisión 28/11/2026). */
  protected readonly principalEdicion = computed(() => this.campanasEmpleado()?.find((c) => c.esPrincipal) ?? null);
  /** Opciones de adicionales: cualquier campaña activa, sin su principal. */
  protected readonly campanasOpciones = computed(() => {
    const principal = this.editando()?.idCartera;
    return this.carterasVisibles().filter((c) => c.idCartera !== principal);
  });
  /** Adicionales que tiene pero quien edita no administra: se muestran y no se tocan. */
  protected readonly campanasAjenas = computed(() => {
    const visibles = new Set(this.carterasVisibles().map((c) => c.idCartera));
    return (this.campanasEmpleado() ?? []).filter((c) => !c.esPrincipal && !visibles.has(c.idCartera));
  });
  protected readonly campanasAjenasTexto = computed(() => this.campanasAjenas().map((c) => c.nombre).join(', '));
  /** Cuentas por campaña adicional actual: con cuentas no se puede quitar. */
  protected readonly cuentasAdicional = computed(() => {
    const m = new Map<number, number>();
    for (const c of this.campanasEmpleado() ?? []) if (!c.esPrincipal) m.set(c.idCartera, c.cuentas);
    return m;
  });
  /** Adicional que ya tiene y en la que tiene cuentas: queda marcada y bloqueada. */
  protected adicionalBloqueada(idCartera: number): boolean {
    return (this.cuentasAdicional().get(idCartera) ?? 0) > 0;
  }
  private readonly campanasSel = signal<number[]>([]);
  protected readonly resumenCampanasEdicion = computed(() => {
    const sel = new Set(this.campanasSel());
    const nombres = this.campanasOpciones().filter((c) => sel.has(c.idCartera)).map((c) => c.nombre);
    return nombres.length ? nombres.join(', ') : '';
  });

  private readonly horario = signal({ entrada: '', salida: '', noAplica: false });
  protected readonly estadoHorario = computed(() =>
    evaluarHorario(this.horario().entrada, this.horario().salida, this.horario().noAplica),
  );


  /**
   * "Sin restricción de horario": las horas se vacían y se bloquean (no se pueden capturar).
   * Al desmarcarlo se desbloquean y regresan las que tenía (o el horario por defecto).
   */
  private horasPrevias = { entrada: '', salida: '' };
  private alternarHoras(sinRestriccion: boolean): void {
    const { horaEntrada: he, horaSalida: hs } = this.formulario.controls;
    if (sinRestriccion) {
      if (he.value || hs.value) this.horasPrevias = { entrada: he.value, salida: hs.value };
      he.setValue('', { emitEvent: false });
      hs.setValue('', { emitEvent: false });
      he.disable({ emitEvent: false });
      hs.disable({ emitEvent: false });
    } else if (he.disabled) {
      he.enable({ emitEvent: false });
      hs.enable({ emitEvent: false });
      // Si no tenía horas (p. ej. venía "Sin restricción"), propone el horario por defecto.
      he.setValue(this.horasPrevias.entrada || HORA_ENTRADA_DEFECTO, { emitEvent: false });
      hs.setValue(this.horasPrevias.salida || HORA_SALIDA_DEFECTO, { emitEvent: false });
    }
    this.horario.set({ entrada: he.value, salida: hs.value, noAplica: sinRestriccion });
  }

  constructor() {
    void this.cargar();
    this.formulario.controls.campanas.valueChanges.subscribe((ids) => this.campanasSel.set(ids ?? []));
    this.formulario.controls.noAplicaHorario.valueChanges.subscribe((sin) => this.alternarHoras(!!sin));
    // La lista se filtra en el navegador; al regresar a la pestaña se recarga para ver
    // cambios hechos en otra pantalla o pestaña (altas, bajas, reactivaciones).
    const alVolver = () => {
      if (document.visibilityState === 'visible' && !this.cargando() && !this.editando()) void this.cargar(true);
    };
    document.addEventListener('visibilitychange', alVolver);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', alVolver));
    this.formulario.valueChanges.subscribe((v) =>
      this.horario.set({ entrada: v.horaEntrada ?? '', salida: v.horaSalida ?? '', noAplica: !!v.noAplicaHorario }),
    );
  }

  /** @param silencioso true = recarga en segundo plano sin barra de progreso ni regresar a la página 1. */
  protected async cargar(silencioso = false): Promise<void> {
    if (!silencioso) this.cargando.set(true);
    const pagina = this.pag.indice();
    try {
      this.todos.set(await this.servicio.consultar({ soloActivos: false }));
      if (silencioso) this.pag.indice.set(pagina);
    } finally {
      this.cargando.set(false);
      this.busco.set(true);
    }
  }

  protected filtrar(valor: string): void {
    this.texto.set(valor ?? '');
    this.pag.reiniciar();
  }

  protected cambiarEstatus(valor: 'activos' | 'inactivos' | 'todos'): void {
    this.estatus.set(valor);
    this.pag.reiniciar();
    void this.cargar(true); // trae lo más reciente (ej. bajas hechas en otra pantalla)
  }

  /** Por qué no se puede editar (se ve al pasar el mouse sobre el botón deshabilitado). */
  protected motivoNoEditar(e: EmpleadoResumen): string {
    if (!e.activo) return 'Está dado de baja. Para cambiar sus datos, reactívalo en Bajas de personal.';
    return `Pertenece a la cartera ${e.cartera ?? '(sin cartera)'}. Para editarlo, cámbiate a esa cartera en "Cambio de cartera".`;
  }

  /**
   * Se editan empleados activos de la cartera de la sesión; ROOT edita a cualquiera activo
   * (el servidor lo vuelve a validar).
   */
  protected puedeEditar(e: EmpleadoResumen): boolean {
    return e.activo && (this.sesion.esRoot() || e.idCartera === this.idCarteraSesion());
  }

  /** Texto de la columna Horario. */
  protected horarioDe(e: EmpleadoResumen): string {
    const horas = e.horaEntrada && e.horaSalida ? `${e.horaEntrada.slice(0, 5)} – ${e.horaSalida.slice(0, 5)}` : '';
    // Sin restricción: puede entrar a cualquier hora (las horas capturadas no se aplican).
    if (!e.aplicaHorario) return 'Sin restricción';
    return horas || e.turno || '—';
  }

  protected async editar(e: EmpleadoResumen): Promise<void> {
    if (!this.catalogos()) {
      try {
        this.catalogos.set(await this.catalogosService.consultar());
      } catch {
        this.avisos.error('No se pudieron cargar los catálogos.');
        return;
      }
    }
    this.errorEdicion.set(null);
    this.horasPrevias = { entrada: e.horaEntrada?.slice(0, 5) ?? '', salida: e.horaSalida?.slice(0, 5) ?? '' };
    this.formulario.controls.horaEntrada.enable({ emitEvent: false });
    this.formulario.controls.horaSalida.enable({ emitEvent: false });
    this.formulario.reset({
      nombre: e.nombre,
      paterno: e.paterno,
      materno: e.materno ?? '',
      idPuesto: e.idPuesto,
      idSexo: e.idSexo,
      horaEntrada: e.horaEntrada?.slice(0, 5) ?? '',
      horaSalida: e.horaSalida?.slice(0, 5) ?? '',
      // El check refleja lo guardado: sin restricción = marcado, tenga o no horas.
      noAplicaHorario: !e.aplicaHorario,
    });
    this.alternarHoras(this.formulario.controls.noAplicaHorario.value);
    this.editando.set(e);
    // Campañas: las que ve quien edita + las que tiene el empleado.
    this.campanasEmpleado.set(null);
    this.campanasIniciales = [];
    this.formulario.controls.campanas.setValue([]);
    void Promise.all([
      // Cualquier campaña activa: se le puede agregar cualquier campaña.
      this.carterasVisibles().length ? Promise.resolve(this.carterasVisibles()) : this.carterasService.destinos(),
      this.servicio.campanas(e.idEmpleado),
    ])
      .then(([visibles, actuales]) => {
        this.carterasVisibles.set(visibles);
        this.campanasEmpleado.set(actuales);
        const ids = new Set(visibles.map((c) => c.idCartera));
        this.campanasIniciales = actuales.filter((c) => !c.esPrincipal && ids.has(c.idCartera)).map((c) => c.idCartera);
        this.formulario.controls.campanas.setValue([...this.campanasIniciales]);
      })
      .catch(() => undefined);
    // Permisos actuales (si quien edita es administrador; si es él mismo, se ven bloqueados).
    this.permisosEdicion.set(null);
    this.ajustes.set(null); // que no se vean los de la persona anterior
    this.cargandoPermisos.set(this.sesion.puedeAdministrarPermisos());
    if (this.sesion.puedeAdministrarPermisos()) {
      void Promise.all([
        this.permisosService.catalogo(),
        this.permisosService.deEmpleado(e.idEmpleado),
        this.permisosService.perfiles(),
      ])
        .then(async ([opciones, actuales, perfiles]) => {
          this.opcionesPermiso.set(opciones);
          this.perfiles.set(perfiles);
          this.permisosEdicion.set(actuales);
          this.perfilEdicion.set(actuales.idPerfil ?? 0);
          this.permisos.set(actuales.permisos);
          this.limpiarAjustes.set(false);
          this.ajustes.set(null);
          if (!actuales.esRoot) {
            const delPerfil = actuales.idPerfil ? await this.permisosService.delPerfil(actuales.idPerfil) : [];
            this.ajustes.set(ajustesPrevios(actuales.permisos, delPerfil, opciones));
          }
        })
        .catch(() => undefined)
        .finally(() => this.cargandoPermisos.set(false));
    }
    // Ventana al centro de la pantalla: no importa en qué renglón esté.
    this.ventana = this.dialogo.open(this.plantillaEditar(), {
      width: '860px',
      maxWidth: '95vw',
      maxHeight: '90vh',
      disableClose: true, // no se cierra por un clic afuera y se pierdan los cambios
      autoFocus: 'input', // en Nombre, no en la X
    });
    this.ventana.afterClosed().subscribe(() => {
      this.editando.set(null);
      this.errorEdicion.set(null);
    });
  }


  /** ¿Cambiaron las campañas adicionales? Solo entonces se mandan. */
  private campanasCambiadas(): boolean {
    if (this.campanasEmpleado() === null) return false;
    const antes = new Set(this.campanasIniciales);
    const ahora = new Set(this.formulario.controls.campanas.value);
    return antes.size !== ahora.size || [...ahora].some((c) => !antes.has(c));
  }

  protected cancelarEdicion(): void {
    this.ventana?.close();
  }

  protected async guardarEdicion(): Promise<void> {
    const e = this.editando();
    if (!e || this.guardando()) return;
    if (this.formulario.invalid || !this.estadoHorario().valido) {
      this.formulario.markAllAsTouched();
      return;
    }
    const v = this.formulario.getRawValue();
    this.guardando.set(true);
    this.errorEdicion.set(null);
    try {
      await this.servicio.editar(e.idEmpleado, {
        nombre: normalizarNombre(v.nombre),
        paterno: normalizarNombre(v.paterno),
        materno: normalizarNombre(v.materno),
        idPuesto: v.idPuesto,
        idSexo: v.idSexo,
        horaEntrada: aServidor(v.horaEntrada),
        horaSalida: aServidor(v.horaSalida),
        aplicaHorario: this.estadoHorario().aplica,
        // Cambiar perfil o "Dejar solo los del perfil" = sus permisos quedan exactamente los del perfil.
        permisos: this.perfilCambiado() || this.limpiarAjustes() ? this.permisos() : undefined,
        asignaPerfil: this.perfilCambiado(),
        idPerfil: this.perfilEdicion() > 0 ? this.perfilEdicion() : null,
        campanasAdicionales: this.campanasCambiadas() ? v.campanas : undefined,
      });
      const nombreCompleto = [v.nombre, v.paterno, v.materno].map((x) => x.trim()).filter(Boolean).join(' ');
      // La nota del horario solo si cambió (el horario se revisa al iniciar sesión).
      const cambioHorario =
        (e.horaEntrada?.slice(0, 5) ?? '') !== v.horaEntrada ||
        (e.horaSalida?.slice(0, 5) ?? '') !== v.horaSalida ||
        e.aplicaHorario !== this.estadoHorario().aplica;
      this.avisos.exito(
        cambioHorario
          ? `Cambios guardados: ${nombreCompleto}. El nuevo horario aplica desde su próximo inicio de sesión.`
          : `Cambios guardados: ${nombreCompleto}.`,
        cambioHorario ? 5000 : 3500,
      );
      this.ventana?.close();
      // Refresca sin regresar a la página 1: el admin sigue donde estaba.
      const pagina = this.pag.indice();
      await this.cargar();
      this.pag.indice.set(pagina);
    } catch (err) {
      this.errorEdicion.set(
        err instanceof HttpErrorResponse && err.status === 400 && err.error?.title
          ? err.error.title
          : 'No se pudieron guardar los cambios. Intenta de nuevo.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
}
