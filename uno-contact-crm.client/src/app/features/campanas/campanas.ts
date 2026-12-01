import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CampanaAdmin } from '../../core/campanas/campanas.models';
import { CampanasService } from '../../core/campanas/campanas.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { LayoutDialogo } from './layout-dialogo';

/** Minúsculas y sin acentos, para buscar sin importar cómo se escriba. */
function normalizar(texto: string): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Pantalla Campañas (30/11/2026): alta y edición de campañas y su layout de carga.
 * Sustituye el alta de campañas que en BABEL hacía el programador directo en la base.
 */
@Component({
  selector: 'app-campanas',
  imports: [
    CerrarVentana,
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    MatTableModule,
    MatTooltipModule,
  ],
  templateUrl: './campanas.html',
  styleUrl: './campanas.css',
})
export class Campanas {
  private readonly servicio = inject(CampanasService);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  private readonly plantillaCampana = viewChild.required<TemplateRef<unknown>>('dlgCampana');
  private ventana: MatDialogRef<unknown> | null = null;

  protected readonly cargando = signal(false);
  protected readonly campanas = signal<CampanaAdmin[]>([]);
  protected readonly texto = signal('');
  protected readonly estatus = signal<'activas' | 'inactivas' | 'todas'>('activas');
  protected readonly columnas = ['num', 'nombre', 'layout', 'resultados', 'cuentas', 'personal', 'estatus', 'acciones'];

  protected readonly visibles = computed(() => {
    const palabras = normalizar(this.texto()).split(/\s+/).filter(Boolean);
    const estatus = this.estatus();
    return this.campanas().filter((c) => {
      if (estatus === 'activas' && !c.activo) return false;
      if (estatus === 'inactivas' && c.activo) return false;
      const t = normalizar(c.nombre);
      return palabras.every((p) => t.includes(p));
    });
  });

  // --- Ventana Nueva / Editar campaña ---
  protected readonly editando = signal<CampanaAdmin | null>(null);
  protected readonly nombre = signal('');
  protected readonly activa = signal(true);
  protected readonly guardando = signal(false);
  protected readonly errorVentana = signal<string | null>(null);

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.campanas.set(await this.servicio.consultar());
    } catch {
      this.avisos.error('No se pudieron cargar las campañas.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected nueva(): void {
    this.abrirVentana(null);
  }

  protected editar(c: CampanaAdmin): void {
    this.abrirVentana(c);
  }

  private abrirVentana(c: CampanaAdmin | null): void {
    this.editando.set(c);
    this.nombre.set(c?.nombre ?? '');
    this.activa.set(c?.activo ?? true);
    this.errorVentana.set(null);
    this.ventana = this.dialogo.open(this.plantillaCampana(), {
      width: '520px',
      maxWidth: '95vw',
      autoFocus: 'first-tabbable',
      disableClose: true,
    });
  }

  protected cerrarVentana(): void {
    this.ventana?.close();
    this.ventana = null;
  }

  protected async guardarCampana(): Promise<void> {
    if (this.guardando()) return;
    const nombre = this.nombre().trim();
    if (!nombre) return this.errorVentana.set('Escribe el nombre de la campaña.');

    const solicitud = { nombre, activo: this.activa() };

    this.guardando.set(true);
    this.errorVentana.set(null);
    try {
      const editando = this.editando();
      const r = editando
        ? await this.servicio.editar(editando.idCartera, solicitud)
        : await this.servicio.crear(solicitud);
      this.cerrarVentana();
      await this.cargar();
      if (editando) {
        this.avisos.exito(`Campaña ${r.nombre} actualizada.`);
      } else {
        // Recién creada: se abre su layout para armarlo de una vez.
        this.avisos.exito(`Campaña ${r.nombre} creada. Ahora arma su layout de carga.`, 2500);
        const creada = this.campanas().find((c) => c.idCartera === r.idCartera);
        if (creada) this.layout(creada);
      }
    } catch (e) {
      this.errorVentana.set(e instanceof HttpErrorResponse ? (e.error?.title ?? 'No se pudo guardar.') : 'No se pudo guardar.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected layout(c: CampanaAdmin): void {
    this.dialogo
      .open(LayoutDialogo, {
        data: { campana: c },
        width: '1200px',
        maxWidth: '96vw',
        maxHeight: '92vh',
        disableClose: true,
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((cambio) => {
        if (cambio) void this.cargar();
      });
  }
}
