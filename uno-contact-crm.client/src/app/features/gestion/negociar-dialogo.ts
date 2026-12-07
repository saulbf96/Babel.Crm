import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ReglaPromesa, ReglasCampana } from '../../core/gestion/gestion.models';
import { CerrarVentana } from '../../shared/cerrar-ventana/cerrar-ventana';
import { dinero, errorPromesa } from './gestion-reglas';
import {
  Cambios,
  DIAS_SEMANA,
  Frecuencia,
  Plan,
  QUINCE_Y_ULTIMO,
  RenglonPago,
  aplicarCambios,
  calcularPlan,
  diaCorto,
  diaInicial,
  frecuenciasDe,
  siguientePago,
} from './negociacion-reglas';

export interface DatosNegociar {
  numeroCuenta: string;
  cliente: string;
  /** null o 0 = la cuenta no trae saldo: lo escribe el gestor. */
  saldo: number | null;
  hoy: string;
  maxPromesa: string;
  reglas: ReglasCampana;
  /** Límites de la opción elegida: descuento, pagos y cada cuándo. */
  regla: ReglaPromesa;
  /** Por qué no se puede usar (ej. ya tiene promesa activa); se puede simular de todos modos. '' = se puede. */
  impedimento: string;
  /** La que ya había hecho, para cambiarla. */
  plan: Plan | null;
}

/** Simula descuento y pagos con la cuenta abierta. No guarda: regresa el plan y se guarda con la gestión. */
@Component({
  selector: 'app-negociar-dialogo',
  imports: [CerrarVentana, FormsModule, MatButtonModule, MatDialogClose, MatIconModule],
  templateUrl: './negociar-dialogo.html',
  styleUrl: './negociar-dialogo.css',
})
export class NegociarDialogo {
  protected readonly datos = inject<DatosNegociar>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<NegociarDialogo, Plan>>(MatDialogRef);

  protected readonly regla = this.datos.regla;
  protected readonly frecuencias = frecuenciasDe(this.regla);
  /** Cada mes, si se puede; si no, lo primero que permita la opción. */
  private readonly frecuenciaInicial = (this.frecuencias.find((f) => f.valor === 'MENSUAL') ?? this.frecuencias[0]).valor;
  protected readonly dinero = dinero;
  protected readonly diaCorto = diaCorto;
  protected readonly diasSemana = DIAS_SEMANA;
  protected readonly quinceYUltimo = QUINCE_Y_ULTIMO;
  protected readonly diasMes = Array.from({ length: 31 }, (_, i) => i + 1);

  private readonly anterior = this.datos.plan;
  protected readonly traeSaldo = (this.datos.saldo ?? 0) > 0;
  protected readonly saldo = signal<number | null>(this.traeSaldo ? this.datos.saldo : (this.anterior?.saldo ?? null));
  protected readonly descuento = signal<number | null>(this.anterior?.descuento ?? null);
  protected readonly frecuencia = signal<Frecuencia>(this.anterior?.frecuencia ?? this.frecuenciaInicial);
  protected readonly numeroPagos = signal<number | null>(this.anterior?.pagos.filter((p) => p.numero > 0).length ?? this.regla.pagosMinimo);
  protected readonly dia = signal(this.anterior?.dia ?? diaInicial(this.frecuenciaInicial, this.datos.hoy));
  protected readonly primerPago = signal(this.anterior?.pagos[0].fecha ?? this.datos.hoy);
  protected readonly inicial = signal<number | null>(this.anterior?.pagos.find((p) => p.numero === 0)?.monto ?? null);

  protected readonly conInicial = computed(() => this.frecuencia() !== 'UN SOLO PAGO' && (this.inicial() ?? 0) > 0);

  /** Cantidades y fechas cambiadas a mano en el calendario (al volver a abrir, como las dejó). */
  private readonly montos = signal<Cambios<number | null>>(this.delAnterior((p) => p.monto));
  private readonly fechas = signal<Cambios<string>>(this.delAnterior((p) => p.fecha));

  private readonly resultado = computed(() =>
    calcularPlan(
      {
        saldo: this.saldo(),
        descuento: this.descuento(),
        frecuencia: this.frecuencia(),
        numeroPagos: this.numeroPagos(),
        dia: this.dia(),
        primerPago: this.primerPago(),
        inicial: this.inicial(),
      },
      this.regla,
    ),
  );
  protected readonly plan = computed(() => {
    const r = this.resultado();
    return typeof r === 'string' ? null : r;
  });
  private readonly calendario = computed(() => {
    const plan = this.plan();
    return plan ? aplicarCambios(plan, this.montos(), this.fechas()) : null;
  });
  protected readonly pagos = computed<RenglonPago[]>(() => this.calendario()?.pagos ?? []);
  protected readonly hayCambios = computed(() =>
    this.pagos().some((p, i) => {
      const original = this.plan()!.pagos[i];
      return p.monto !== original.monto || p.fecha !== original.fecha;
    }),
  );
  /** El primer pago será la promesa: debe cumplir las reglas de la campaña. */
  protected readonly error = computed(() => {
    const r = this.resultado();
    if (typeof r === 'string') return r;
    const calendario = this.calendario()!;
    if (calendario.error) return calendario.error;
    const { monto, fecha } = calendario.pagos[0];
    const e = errorPromesa(monto, fecha, this.datos.hoy, this.datos.maxPromesa, this.datos.reglas, this.datos.saldo);
    return e ? `Primer pago: ${e}` : '';
  });

  // ---------- Datos de arriba: al cambiarlos se vuelve a hacer el reparto o las fechas ----------
  protected cambiarFrecuencia(f: Frecuencia): void {
    this.frecuencia.set(f);
    this.dia.set(diaInicial(f, this.datos.hoy));
    this.montos.set({});
    this.ponerPrimerPago();
  }

  protected cambiarDia(dia: number): void {
    this.dia.set(dia);
    // Con pago inicial, ese se queda en su fecha y los demás se acomodan al día elegido.
    if (this.conInicial()) this.fechas.set({});
    else this.ponerPrimerPago();
  }

  protected cambiarInicial(monto: number | null): void {
    const antes = this.conInicial();
    this.inicial.set(monto);
    this.montos.set({});
    if (antes !== this.conInicial()) this.ponerPrimerPago();
  }

  protected cambiarPrimerPago(fecha: string): void {
    this.primerPago.set(fecha);
    this.fechas.set({});
  }

  protected cambiarNumero(n: number | null): void {
    this.numeroPagos.set(n);
    this.montos.set({});
    this.fechas.set({});
  }

  /** Saldo o descuento: cambia lo que se reparte. */
  protected cambiarTotal(dato: 'saldo' | 'descuento', valor: number | null): void {
    this[dato].set(valor);
    this.montos.set({});
  }

  // ---------- Calendario ----------
  protected editarMonto(p: RenglonPago, monto: number | null): void {
    this.montos.update((m) => ({ ...m, [p.numero]: monto }));
  }

  protected editarFecha(p: RenglonPago, esPrimero: boolean, fecha: string): void {
    // La del primer pago es la misma de arriba: los demás se recorren.
    if (esPrimero && fecha) this.cambiarPrimerPago(fecha);
    else this.fechas.update((f) => ({ ...f, [p.numero]: fecha }));
  }

  protected deshacerCambios(): void {
    this.montos.set({});
    this.fechas.set({});
  }

  private ponerPrimerPago(): void {
    const { hoy } = this.datos;
    const desdeHoy = this.conInicial() || this.frecuencia() === 'UN SOLO PAGO';
    this.cambiarPrimerPago(desdeHoy ? hoy : siguientePago(hoy, this.frecuencia(), this.dia(), true));
  }

  private delAnterior<T>(dato: (p: Plan['pagos'][number]) => T): Cambios<T> {
    return Object.fromEntries((this.anterior?.pagos ?? []).map((p) => [p.numero, dato(p)]));
  }

  protected usar(): void {
    const plan = this.plan();
    if (!plan || this.error() || this.datos.impedimento) return;
    // Sin error, todos los renglones ya tienen cantidad.
    this.ref.close({ ...plan, pagos: this.pagos().map((p) => ({ ...p, monto: p.monto! })) });
  }
}
