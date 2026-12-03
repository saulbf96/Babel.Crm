import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { PAGINADOR_EN_ESPANOL, Paginacion, TAMANOS_PAGINA } from '../../shared/paginacion/paginacion';
import { AvisoCarga, CargaAsignacion, ResumenCarga } from '../../core/cargas/cargas.models';
import { CargasService } from '../../core/cargas/cargas.service';
import { SeguimientoCargasService } from '../../core/cargas/seguimiento-cargas.service';
import { Cartera } from '../../core/catalogos/catalogos.models';
import { CatalogosService } from '../../core/catalogos/catalogos.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { exportarExcel, marcaArchivo } from '../../shared/exportar/excel';
import { MB_CARGA, validarArchivo } from '../../shared/archivos/validar-archivo';

/** yyyy-MM-dd en hora local (para comparar con los <input type="date">). */
function fechaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ESTADOS: Record<string, string> = {
  V: 'Entra con avisos',
  R: 'Repetida (se usó la última)',
  S: 'Sin número de cuenta (no entra)',
  X: 'No se aplica (falta dato obligatorio)',
};

const ESTATUS: Record<string, { texto: string; clase: string }> = {
  APLICADA: { texto: 'Aplicada', clase: 'chip ok' },
  PREPARADA: { texto: 'Sin confirmar', clase: 'chip aviso' },
  LEYENDO: { texto: 'Sin terminar', clase: 'chip no' },
  CANCELADA: { texto: 'Cancelada', clase: 'chip no' },
  ERROR: { texto: 'Con error', clase: 'chip no' },
  RECIBIDA: { texto: 'Solo registrada', clase: 'chip no' },
};

/**
 * Carga de asignaciones tipo Cuadre (30/11/2026). El archivo diario es la foto completa de la campaña:
 * se valida con su layout, pasa a la temporal, se muestra la vista previa y al confirmar se aplica.
 * Leer y aplicar los hace el servidor: se puede salir o recargar y al regresar se retoma (02/12/2026).
 */
@Component({
  selector: 'app-carga-asignaciones',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTableModule,
  ],
  providers: [PAGINADOR_EN_ESPANOL],
  templateUrl: './carga-asignaciones.html',
  styleUrl: './carga-asignaciones.css',
})
export class CargaAsignaciones {
  private readonly catalogosService = inject(CatalogosService);
  private readonly cargasService = inject(CargasService);
  private readonly seguimiento = inject(SeguimientoCargasService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  protected readonly carteras = signal<Cartera[]>([]);
  protected readonly carteraId = signal(0);
  protected readonly archivo = signal<File | null>(null);
  protected readonly cargando = signal(true);
  /** El archivo va en camino: lo único que sí depende de que la página siga abierta. */
  protected readonly subiendo = signal(false);
  private readonly confirmando = signal(false);

  /** La carga que se sigue, si es de la campaña elegida. */
  private readonly carga = computed(() => {
    const c = this.seguimiento.actual();
    return c?.idCartera === this.carteraId() ? c : null;
  });
  protected readonly leyendo = computed(() => (this.carga()?.enProceso === 'LEYENDO' ? this.carga() : null));
  protected readonly revisando = computed(() => this.subiendo() || !!this.leyendo());
  protected readonly aplicando = computed(() => this.confirmando() || this.carga()?.enProceso === 'APLICANDO');

  /** Vista previa de la carga subida (null = todavía no se sube nada). */
  protected readonly previa = computed(() => {
    const c = this.carga();
    return c?.enProceso === 'APLICANDO' || (c?.estatus === 'PREPARADA' && !c.enProceso) ? c : null;
  });
  protected readonly confirmoMasiva = signal(false);
  /** Resultado de la carga que se acaba de aplicar. */
  protected readonly resultado = computed(() => {
    const c = this.carga();
    return c?.estatus === 'APLICADA' && !c.enProceso ? c : null;
  });

  protected readonly problemas = computed(() => {
    const p = this.previa();
    return p ? p.repetidas + p.sinCuenta + p.rechazadas + p.conAvisos : 0;
  });

  protected readonly cargas = signal<CargaAsignacion[]>([]);

  // ---------- Filtros del historial (30/11/2026): fechas y estatus, instantáneos ----------
  protected readonly hoy = fechaLocal(new Date());
  protected readonly desde = signal('');
  protected readonly hasta = signal('');
  protected readonly filtroEstatus = signal<'' | 'APLICADA' | 'CANCELADA' | 'PREPARADA'>('');
  protected readonly hayFiltros = computed(() => !!(this.desde() || this.hasta() || this.filtroEstatus()));
  protected readonly cargasFiltradas = computed(() => {
    const desde = this.desde(), hasta = this.hasta(), estatus = this.filtroEstatus();
    return this.cargas().filter((c) => {
      const dia = fechaLocal(new Date(c.fechaAplicacion ?? c.fechaInicio));
      if (desde && dia < desde) return false;
      if (hasta && dia > hasta) return false;
      if (estatus && c.estatus !== estatus) return false;
      return true;
    });
  });

  protected limpiarFiltros(): void {
    this.desde.set('');
    this.hasta.set('');
    this.filtroEstatus.set('');
    this.pag.reiniciar();
  }

  protected readonly pag = new Paginacion(this.cargasFiltradas);
  protected readonly tamanos = TAMANOS_PAGINA;
  protected readonly columnas = ['num', 'fecha', 'archivo', 'estatus', 'subieron', 'asignados', 'usuario'];

  constructor() {
    this.seguimiento.pantallaAbierta = true;
    inject(DestroyRef).onDestroy(() => (this.seguimiento.pantallaAbierta = false));

    // Cada vez que la carga cambia de paso se refresca el historial (no en cada consulta).   
    const paso = computed(() => {
      const c = this.carga();
      return c ? `${c.idCarga}|${c.estatus}|${c.enProceso ?? ''}` : '';
    });
    effect(() => {
      if (!paso()) return;
      untracked(() => {
        if (this.resultado()) this.archivo.set(null);
        void this.cargarHistorial();
      });
    });
    void this.inicializar();
  }

  private async inicializar(): Promise<void> {
    this.cargando.set(true);
    try {
      const catalogos = await this.catalogosService.consultar();
      this.carteras.set(catalogos.carteras);
      // Si dejó una carga a medias, se abre directo en su campaña.
      await this.seguimiento.retomar();
      const actual = this.seguimiento.actual()?.idCartera ?? this.sesion.sesion()?.idCartera;
      this.carteraId.set(catalogos.carteras.some((c) => c.idCartera === actual) ? actual! : (catalogos.carteras[0]?.idCartera ?? 0));
      await this.cargarHistorial();
      await this.retomarDeLaCampana();
    } catch {
      this.avisos.error('No se pudieron cargar las campañas.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected async cambiarCartera(idCartera: number): Promise<void> {
    this.carteraId.set(idCartera);
    this.archivo.set(null);
    this.confirmoMasiva.set(false);
    await this.cargarHistorial();
    await this.retomarDeLaCampana();
  }

  /** Si la última carga de la campaña quedó en proceso o sin confirmar, se muestra donde se quedó. */
  private async retomarDeLaCampana(): Promise<void> {
    const ultima = this.cargas()[0]; // vienen de la más nueva a la más vieja
    const actual = this.carga();
    if (actual?.enProceso) return;
    if (ultima && ['LEYENDO', 'PREPARADA'].includes(ultima.estatus)) {
      try {
        const c = await this.cargasService.consultarCarga(ultima.idCarga);
        if (c.idCartera === this.carteraId() && (c.enProceso || c.estatus === 'PREPARADA')) this.seguimiento.seguir(c);
      } catch {
        /* queda en el historial */
      }
    } else if (actual && (actual.idCarga !== ultima?.idCarga || actual.estatus !== ultima.estatus)) {
      this.seguimiento.olvidar(); // alguien más ya la aplicó, la canceló o subió otra
    }
  }

  protected async cargarHistorial(): Promise<void> {
    try {
      this.cargas.set(await this.cargasService.consultar(this.carteraId() || undefined));
    } catch {
      this.avisos.error('No se pudo cargar el historial de cargas.');
    }
  }

  protected seleccionarArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    const invalido = archivo ? validarArchivo(archivo, MB_CARGA) : null;
    if (invalido) {
      this.avisos.error(invalido, 8000, 'Archivo no válido');
      this.archivo.set(null);
      return;
    }
    this.archivo.set(archivo);
    if (this.resultado()) this.seguimiento.olvidar();
  }

  protected quitarArchivo(): void {
    this.archivo.set(null);
  }

  /** Paso 1: sube el archivo; el servidor lo lee y al terminar sale la vista previa (no cambia ninguna cuenta). */
  protected async revisar(): Promise<void> {
    const archivo = this.archivo();
    if (!archivo || !this.carteraId() || this.revisando()) return;

    this.subiendo.set(true);
    this.confirmoMasiva.set(false);
    try {
      this.seguimiento.seguir(await this.cargasService.preparar(this.carteraId(), archivo));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo revisar el archivo.'), 12000, 'Archivo no válido');
    } finally {
      this.subiendo.set(false);
    }
  }

  /** Paso 2: el servidor aplica la carga (todo o nada); el aviso al terminar lo da el seguimiento. */
  protected async confirmar(): Promise<void> {
    const p = this.previa();
    if (!p || this.aplicando()) return;
    if (p.salidaMasiva && !this.confirmoMasiva()) return;

    this.confirmando.set(true);
    try {
      this.seguimiento.seguir(await this.cargasService.aplicar(p.idCarga, p.salidaMasiva && this.confirmoMasiva()));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo aplicar la carga.'), 10000);
    } finally {
      this.confirmando.set(false);
    }
  }

  protected async cancelar(): Promise<void> {
    const p = this.previa();
    if (!p || this.aplicando()) return;
    try {
      await this.cargasService.cancelar(p.idCarga);
      this.seguimiento.olvidar();
      this.avisos.exito('Carga cancelada. No se cambió ninguna cuenta.');
    } catch (e) {
      // Pudo aplicarla o cancelarla alguien más: se muestra cómo quedó de verdad.
      this.avisos.error(this.mensaje(e, 'No se pudo cancelar la carga.'));
      await this.cargarHistorial();
      await this.retomarDeLaCampana();
      return;
    }
    await this.cargarHistorial();
  }

  /** Excel con las filas que traen algún aviso, para revisarlas o corregir el archivo. */
  protected async descargarAvisos(): Promise<void> {
    const p = this.previa() ?? this.resultado();
    if (!p) return;
    try {
      const filas = await this.cargasService.avisos(p.idCarga);
      await exportarExcel<AvisoCarga>({
        archivo: `Avisos carga ${p.cartera} ${marcaArchivo()}`,
        hoja: 'Avisos',
        titulo: `Avisos de la carga de ${p.cartera}`,
        detalle: `Archivo: ${p.nombreArchivo} · ${filas.length} filas con aviso · Descargado por ${this.sesion.usuario()} el ${new Date().toLocaleString('es-MX')}`,
        columnas: [
          { titulo: 'Fila en el archivo', valor: (f) => f.fila, ancho: 12 },
          { titulo: 'Número de cuenta', valor: (f) => f.numeroCuenta ?? '', ancho: 22 },
          { titulo: 'Qué pasó', valor: (f) => ESTADOS[f.estado] ?? f.estado, ancho: 34 },
          { titulo: 'Detalle', valor: (f) => f.avisos ?? '', ancho: 70, ajustar: true },
        ],
        filas,
      });
    } catch {
      this.avisos.error('No se pudo descargar el Excel de avisos.');
    }
  }

  protected estatus(c: CargaAsignacion): { texto: string; clase: string } {
    const enCurso = this.carga();
    if (enCurso?.idCarga === c.idCarga && enCurso.enProceso) return { texto: 'En proceso', clase: 'chip aviso' };
    return ESTATUS[c.estatus] ?? { texto: c.estatus, clase: 'chip no' };
  }

  /** Cuentas válidas del archivo: las que se ven en la campaña al confirmar. */
  protected asignados(c: { nuevas: number; actualizadas: number; reactivadas: number }): number {
    return c.nuevas + c.actualizadas + c.reactivadas;
  }

  protected porcentajeSalen(p: ResumenCarga): number {
    return p.activasAntes ? Math.round((p.salen * 100) / p.activasAntes) : 0;
  }

  private mensaje(e: unknown, defecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? defecto) : defecto;
  }
}


