import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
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
  RECIBIDA: { texto: 'Solo registrada', clase: 'chip no' },
};

/**
 * Carga de asignaciones tipo Cuadre (30/11/2026). El archivo diario es la foto completa de la campaña:
 * se valida con su layout, pasa a la temporal, se muestra la vista previa y al confirmar se aplica.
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
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  protected readonly carteras = signal<Cartera[]>([]);
  protected readonly carteraId = signal(0);
  protected readonly archivo = signal<File | null>(null);
  protected readonly cargando = signal(true);
  protected readonly revisando = signal(false);
  protected readonly aplicando = signal(false);

  /** Vista previa de la carga subida (null = todavía no se sube nada). */
  protected readonly previa = signal<ResumenCarga | null>(null);
  protected readonly confirmoMasiva = signal(false);
  /** Resultado de la última carga aplicada en esta pantalla. */
  protected readonly resultado = signal<ResumenCarga | null>(null);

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
  protected readonly columnas = ['num', 'fecha', 'archivo', 'estatus', 'nuevas', 'actualizadas', 'reactivadas', 'salen', 'usuario'];

  constructor() {
    void this.inicializar();
  }

  private async inicializar(): Promise<void> {
    this.cargando.set(true);
    try {
      const catalogos = await this.catalogosService.consultar();
      this.carteras.set(catalogos.carteras);
      const actual = this.sesion.sesion()?.idCartera;
      this.carteraId.set(catalogos.carteras.some((c) => c.idCartera === actual) ? actual! : (catalogos.carteras[0]?.idCartera ?? 0));
      await this.cargarHistorial();
    } catch {
      this.avisos.error('No se pudieron cargar las campañas.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected async cambiarCartera(idCartera: number): Promise<void> {
    if (this.previa()) await this.cancelar(false);
    this.carteraId.set(idCartera);
    this.resultado.set(null);
    await this.cargarHistorial();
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
    this.resultado.set(null);
  }

  protected quitarArchivo(): void {
    this.archivo.set(null);
  }

  /** Paso 1: sube el archivo y trae la vista previa (no cambia ninguna cuenta). */
  protected async revisar(): Promise<void> {
    const archivo = this.archivo();
    if (!archivo || !this.carteraId() || this.revisando()) return;

    this.revisando.set(true);
    this.resultado.set(null);
    try {
      this.previa.set(await this.cargasService.preparar(this.carteraId(), archivo));
      this.confirmoMasiva.set(false);
      await this.cargarHistorial();
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo revisar el archivo.'), 12000, 'Archivo no válido');
    } finally {
      this.revisando.set(false);
    }
  }

  /** Paso 2: aplica la carga (todo o nada). */
  protected async confirmar(): Promise<void> {
    const p = this.previa();
    if (!p || this.aplicando()) return;
    if (p.salidaMasiva && !this.confirmoMasiva()) return;

    this.aplicando.set(true);
    try {
      const r = await this.cargasService.aplicar(p.idCarga, p.salidaMasiva && this.confirmoMasiva());
      this.resultado.set(r);
      this.previa.set(null);
      this.archivo.set(null);
      this.avisos.exito(`Carga aplicada en ${r.cartera}.`);
      await this.cargarHistorial();
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo aplicar la carga.'), 10000);
    } finally {
      this.aplicando.set(false);
    }
  }

  protected async cancelar(avisar = true): Promise<void> {
    const p = this.previa();
    if (!p) return;
    try {
      await this.cargasService.cancelar(p.idCarga);
    } catch {
      /* ya estaba cerrada */
    }
    this.previa.set(null);
    if (avisar) this.avisos.exito('Carga cancelada. No se cambió ninguna cuenta.');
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

  protected estatus(e: string): { texto: string; clase: string } {
    return ESTATUS[e] ?? { texto: e, clase: 'chip no' };
  }

  protected porcentajeSalen(p: ResumenCarga): number {
    return p.activasAntes ? Math.round((p.salen * 100) / p.activasAntes) : 0;
  }

  private mensaje(e: unknown, defecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? defecto) : defecto;
  }
}
