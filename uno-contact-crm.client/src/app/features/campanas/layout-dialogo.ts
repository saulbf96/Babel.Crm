import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  CampanaAdmin,
  DESTINOS,
  Destino,
  LayoutCampana,
  Origen,
  TIPOS_DATO,
  TipoDato,
  VersionLayout,
} from '../../core/campanas/campanas.models';
import { CampanasService } from '../../core/campanas/campanas.service';
import { FilaLayout, aCampos, combinar, desdeAnalisis, desdeCampos, numerar, validarLayout } from '../../core/campanas/layout';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { MB_LAYOUT, validarArchivo } from '../../shared/archivos/validar-archivo';

export interface DatosLayoutDialogo {
  campana: CampanaAdmin;
}

/**
 * Editor del layout de carga de una campaña (30/11/2026).
 * Se arma capturando columnas en pantalla o leyendo un archivo de ejemplo; al editar, también se puede
 * leer un archivo para agregar las columnas nuevas. Guardar crea una versión nueva.
 */
@Component({
  selector: 'app-layout-dialogo',
  imports: [
    CerrarVentana,
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './layout-dialogo.html',
  styleUrl: './layout-dialogo.css',
})
export class LayoutDialogo {
  private readonly servicio = inject(CampanasService);
  private readonly avisos = inject(AvisosService);
  private readonly ventana = inject(MatDialogRef<LayoutDialogo, boolean>);
  protected readonly campana = inject<DatosLayoutDialogo>(MAT_DIALOG_DATA).campana;
  private readonly selectorArchivo = viewChild.required<ElementRef<HTMLInputElement>>('archivo');

  protected readonly tipos = TIPOS_DATO;
  protected readonly destinos = DESTINOS;

  protected readonly cargando = signal(true);
  protected readonly leyendo = signal(false);
  protected readonly guardando = signal(false);

  /** Layout vigente (null = la campaña aún no tiene). */
  protected readonly vigente = signal<LayoutCampana | null>(null);
  protected readonly versiones = signal<VersionLayout[]>([]);
  /** Versión anterior que se está viendo (solo lectura). null = editando. */
  protected readonly viendo = signal<LayoutCampana | null>(null);

  protected readonly filas = signal<FilaLayout[]>([]);
  protected readonly origen = signal<Origen>('MANUAL');
  protected readonly archivoLeido = signal<{ nombre: string; filas: number; columnas: number } | null>(null);
  /** Esconde las columnas que vinieron vacías en el archivo leído (para revisar primero las que traen datos). */
  protected readonly ocultarVacias = signal(false);
  protected readonly modificado = signal(false);

  protected readonly visibles = computed(() => {
    const filas = this.viendo() ? desdeCampos(this.viendo()!.campos) : this.filas();
    return filas
      .map((fila, indice) => ({ fila, indice }))
      .filter((x) => !this.ocultarVacias() || x.fila.vacios !== 100);
  });

  protected readonly conteo = computed(() => {
    const f = this.filas();
    return {
      total: f.length,
      seGuardan: f.filter((x) => x.destino !== 'IGNORAR').length,
      ignoradas: f.filter((x) => x.destino === 'IGNORAR').length,
      nuevas: f.filter((x) => x.estado === 'nueva').length,
      noVienen: f.filter((x) => x.estado === 'no-viene').length,
      vacias: f.filter((x) => x.vacios === 100).length,
    };
  });

  protected readonly errores = computed(() => validarLayout(aCampos(this.filas())));

  /** Casilla "todas" del encabezado Gestor: sobre las filas que se ven y no están en Ignorar. */
  private readonly marcables = computed(() => this.visibles().filter((x) => x.fila.destino !== 'IGNORAR'));
  protected readonly gestorTodas = computed(() => this.marcables().length > 0 && this.marcables().every((x) => x.fila.visibleGestor));
  protected readonly gestorAlgunas = computed(() => !this.gestorTodas() && this.marcables().some((x) => x.fila.visibleGestor));

  protected marcarGestorTodas(marcar: boolean): void {
    const indices = new Set(this.marcables().map((x) => x.indice));
    this.filas.update((f) => f.map((x, i) => (indices.has(i) ? { ...x, visibleGestor: marcar } : x)));
    this.modificado.set(true);
  }

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [layout, versiones] = await Promise.all([
        this.servicio.layout(this.campana.idCartera),
        this.servicio.versiones(this.campana.idCartera),
      ]);
      this.vigente.set(layout);
      this.versiones.set(versiones);
      this.filas.set(layout ? desdeCampos(layout.campos) : []);
    } catch {
      this.avisos.error('No se pudo leer el layout de la campaña.');
    } finally {
      this.cargando.set(false);
    }
  }

  // ------------------------------------------------------------ edición
  protected agregar(): void {
    const ocupada = (d: Destino) => this.filas().some((f) => f.destino === d);
    const destino: Destino = ocupada('LLAVE') ? 'ADICIONAL' : 'LLAVE';
    this.filas.update((f) =>
      numerar([
        ...f,
        {
          orden: 0,
          columna: '',
          etiqueta: '',
          tipoDato: 'TEXTO',
          destino,
          obligatorio: destino === 'LLAVE',
          visibleGestor: false,
          estado: 'nueva',
          vacios: null,
          ejemplos: [],
        },
      ]),
    );
    this.modificado.set(true);
    this.ocultarVacias.set(false);
    // Enfoca el nombre de la columna nueva.
    setTimeout(() => document.querySelector<HTMLInputElement>('.tabla-layout tbody tr:last-child input')?.focus());
  }

  protected quitar(indice: number): void {
    this.filas.update((f) => numerar(f.filter((_, i) => i !== indice)));
    this.modificado.set(true);
  }

  protected quitarNoVienen(): void {
    this.filas.update((f) => numerar(f.filter((x) => x.estado !== 'no-viene')));
    this.modificado.set(true);
  }

  protected mover(indice: number, paso: -1 | 1): void {
    const destino = indice + paso;
    this.filas.update((f) => {
      if (destino < 0 || destino >= f.length) return f;
      const copia = [...f];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return numerar(copia);
    });
    this.modificado.set(true);
  }

  protected cambiar<K extends 'columna' | 'etiqueta' | 'obligatorio' | 'visibleGestor'>(
    indice: number,
    campo: K,
    valor: FilaLayout[K],
  ): void {
    this.filas.update((f) => f.map((x, i) => (i === indice ? { ...x, [campo]: valor } : x)));
    this.modificado.set(true);
  }

  protected cambiarTipo(indice: number, tipo: TipoDato): void {
    this.filas.update((f) => f.map((x, i) => (i === indice ? { ...x, tipoDato: tipo } : x)));
    this.modificado.set(true);
  }

  /** Al elegir destino se ajusta lo obvio: teléfono → tipo Teléfono; cuenta → obligatoria; ignorar → no se ve. */
  protected cambiarDestino(indice: number, destino: Destino): void {
    this.filas.update((f) =>
      f.map((x, i) => {
        if (i !== indice) return x;
        let tipoDato = x.tipoDato;
        if (destino === 'TELEFONO') tipoDato = 'TELEFONO';
        if (destino === 'SALDO' && tipoDato !== 'ENTERO') tipoDato = 'DECIMAL';
        if (destino === 'NOMBRE') tipoDato = 'TEXTO';
        if (destino === 'LLAVE' && tipoDato !== 'ENTERO') tipoDato = 'TEXTO';
        return {
          ...x,
          destino,
          tipoDato,
          obligatorio: destino === 'LLAVE' ? true : x.obligatorio,
          visibleGestor: destino === 'IGNORAR' ? false : x.visibleGestor,
        };
      }),
    );
    this.modificado.set(true);
  }

  // ------------------------------------------------------------ archivo
  protected elegirArchivo(): void {
    this.selectorArchivo().nativeElement.value = '';
    this.selectorArchivo().nativeElement.click();
  }

  protected async leerArchivo(evento: Event): Promise<void> {
    const archivo = (evento.target as HTMLInputElement).files?.[0];
    if (!archivo) return;
    const invalido = validarArchivo(archivo, MB_LAYOUT);
    if (invalido) {
      this.avisos.error(invalido, 8000, 'Archivo no válido');
      return;
    }

    this.leyendo.set(true);
    try {
      const analisis = await this.servicio.analizar(archivo);
      const hayLayout = this.filas().length > 0;
      this.filas.set(hayLayout ? combinar(this.filas(), analisis) : desdeAnalisis(analisis));
      this.origen.set('ARCHIVO');
      this.archivoLeido.set({ nombre: analisis.nombreArchivo, filas: analisis.filas, columnas: analisis.columnas.length });
      this.modificado.set(true);
      this.viendo.set(null);
      // Se muestran TODAS en orden; "Ocultar vacías" queda a elección del usuario.
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo leer el archivo.'));
    } finally {
      this.leyendo.set(false);
    }
  }

  // ------------------------------------------------------------ versiones
  protected async verVersion(valor: string): Promise<void> {
    const version = Number(valor);
    if (!version || version === this.vigente()?.version) {
      this.viendo.set(null);
      return;
    }
    try {
      this.viendo.set(await this.servicio.layout(this.campana.idCartera, version));
    } catch {
      this.avisos.error('No se pudo leer esa versión.');
    }
  }

  /** Copia la versión que se está viendo al editor (para regresar a ella, se guarda como versión nueva). */
  protected usarComoBase(): void {
    const v = this.viendo();
    if (!v) return;
    this.filas.set(desdeCampos(v.campos));
    this.origen.set('MANUAL');
    this.archivoLeido.set(null);
    this.viendo.set(null);
    this.modificado.set(true);
  }

  // ------------------------------------------------------------ guardar
  protected async guardar(): Promise<void> {
    if (this.errores().length || this.guardando()) return;
    this.guardando.set(true);
    try {
      const r = await this.servicio.guardarLayout(
        this.campana.idCartera,
        aCampos(this.filas()),
        this.origen(),
        this.archivoLeido()?.nombre ?? null,
      );
      this.avisos.exito(r.mensaje);
      this.ventana.close(r.cambio);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar el layout.'));
    } finally {
      this.guardando.set(false);
    }
  }

  protected cerrar(): void {
    this.ventana.close(false);
  }

  protected textoDestino(d: Destino): string {
    return DESTINOS.find((x) => x.valor === d)?.texto ?? d;
  }


  private mensaje(e: unknown, defecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? defecto) : defecto;
  }
}
