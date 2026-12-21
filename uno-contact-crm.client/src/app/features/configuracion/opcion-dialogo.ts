import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { CampoGestion, FrecuenciaPago, ReglaPromesa, TipoGestion } from '../../core/gestion/gestion.models';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { nombreBonito } from '../gestion/gestion-reglas';
import { FRECUENCIAS, PAGOS_MAXIMOS, REGLA_INICIAL } from '../gestion/negociacion-reglas';
import { PEDIR, PREGUNTAS_MAXIMAS, TIPOS_CAMPO, aceptaVarios, avisoAlAbrir, errorOpcion, limpiar, lugaresPara } from './tipificacion-reglas';

export interface DatosOpcion {
  opcion: TipoGestion;
  nueva: boolean;
  /** El árbol como va en pantalla. */
  tipos: TipoGestion[];
  calificaciones: { idCalificacion: number; nombre: string }[];
}

/** Agrega o edita una opción del árbol. No guarda: regresa la opción y queda como cambio pendiente. */
@Component({
  selector: 'app-opcion-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatCheckboxModule, MatDialogClose, MatIconModule],
  templateUrl: './opcion-dialogo.html',
  styleUrls: ['../gestion/negociar-dialogo.css', './opcion-dialogo.css'],
})
export class OpcionDialogo {
  protected readonly datos = inject<DatosOpcion>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<OpcionDialogo, TipoGestion>>(MatDialogRef);

  protected readonly tiposCampo = TIPOS_CAMPO;
  protected readonly pedir = PEDIR;
  protected readonly frecuencias = FRECUENCIAS.filter((f) => f.valor !== 'UN SOLO PAGO') as { valor: FrecuenciaPago; texto: string }[];
  protected readonly pagosMaximos = PAGOS_MAXIMOS;
  protected readonly preguntasMaximas = PREGUNTAS_MAXIMAS;
  protected readonly nombreBonito = nombreBonito;
  protected readonly aceptaVarios = aceptaVarios;

  protected readonly opcion = signal<TipoGestion>({ ...this.datos.opcion, nombre: nombreBonito(this.datos.opcion.nombre) });
  protected readonly regla = computed(() => this.opcion().regla ?? REGLA_INICIAL);
  protected readonly campos = computed(() => this.opcion().campos ?? []);
  /** Con opciones adentro solo abre el siguiente nivel: nada más tiene nombre y lugar. */
  protected readonly carpeta = this.datos.tipos.some((t) => t.idPadre === this.datos.opcion.idTipoGestion);
  protected readonly conContacto = this.datos.opcion.contacto !== 'NO';
  protected readonly lugares = lugaresPara(this.datos.opcion, this.datos.tipos);
  protected readonly avisoPadre = computed(() => avisoAlAbrir(this.datos.tipos.find((t) => t.idTipoGestion === this.opcion().idPadre)));
  protected readonly error = signal('');

  protected cambiar(datos: Partial<TipoGestion>): void {
    this.opcion.update((o) => ({ ...o, ...datos }));
    this.error.set('');
  }

  protected cambiarAccion(accion: TipoGestion['accion']): void {
    this.cambiar({ accion, regla: accion === 'PROMESA' ? this.regla() : null });
  }

  protected cambiarRegla(datos: Partial<ReglaPromesa>): void {
    this.cambiar({ regla: { ...this.regla(), ...datos } });
  }

  protected marcarFrecuencia(f: FrecuenciaPago, si: boolean): void {
    const otras = this.regla().frecuencias.filter((x) => x !== f);
    this.cambiarRegla({ frecuencias: si ? [...otras, f] : otras });
  }

  // ---------- Preguntas ----------
  protected agregarPregunta(): void {
    this.cambiar({ campos: [...this.campos(), { etiqueta: '', tipo: 'TEXTO', obligatorio: false }] });
  }

  protected cambiarPregunta(i: number, datos: Partial<CampoGestion>): void {
    this.cambiar({ campos: this.campos().map((c, n) => (n === i ? { ...c, ...datos } : c)) });
  }

  protected quitarPregunta(i: number): void {
    this.cambiar({ campos: this.campos().filter((_, n) => n !== i) });
  }

  protected subirPregunta(i: number): void {
    const c = [...this.campos()];
    [c[i - 1], c[i]] = [c[i], c[i - 1]];
    this.cambiar({ campos: c });
  }

  protected listo(): void {
    const o = limpiar(this.opcion());
    // Revisa lo capturado (no lo limpio), para no quitar una pregunta vacía sin avisar.
    const error = errorOpcion(this.opcion(), this.datos.tipos);
    if (error) return this.error.set(error);
    const calificacion = this.datos.calificaciones.find((c) => c.idCalificacion === o.idCalificacion)?.nombre ?? null;
    this.ref.close({ ...o, calificacion });
  }
}
