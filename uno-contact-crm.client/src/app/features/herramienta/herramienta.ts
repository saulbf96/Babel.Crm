import { AvisosService } from '../../shared/avisos/avisos.service';
import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { GestionService } from '../../core/gestion/gestion.service';
import {
  CuentaDetalle,
  CuentaResumen,
  DemograficoResumen,
  GestionResumen,
  PromesaResumen,
  TelefonoResumen,
} from '../../core/gestion/gestion.models';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import {
  AgendaResumen,
  NegociacionResumen,
  SolicitudActualizaDemografico,
  SolicitudAgenda,
  SolicitudNegociacion,
} from '../../core/herramientas/herramientas.models';

const TITULOS: Record<string, string> = {
  calculadora: 'Calculadora / Negociaciones',
  'actualiza-informacion': 'Actualiza Información',
  expedientes: 'Expedientes',
  'agendar-llamada': 'Agendar Llamada',
};

/** Agendar llamada, Calculadora, Actualiza información y Expedientes. El modo llega desde `data.modo` de la ruta. */
@Component({
  selector: 'app-herramienta',
  imports: [
    CurrencyPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  templateUrl: './herramienta.html',
  styleUrl: './herramienta.css',
})
export class Herramienta {
  private readonly gestion = inject(GestionService);
  private readonly herramientas = inject(HerramientasService);
  private readonly avisos = inject(AvisosService);

  readonly modo = input('');

  protected readonly titulo = computed(() => TITULOS[this.modo()] ?? 'Herramienta');

  protected filtro = '';

  protected readonly cuentas = signal<CuentaResumen[]>([]);
  protected readonly idCuenta = signal<number | null>(null);
  protected readonly cuenta = signal<CuentaDetalle | null>(null);
  protected readonly telefonos = signal<TelefonoResumen[]>([]);
  protected readonly gestiones = signal<GestionResumen[]>([]);
  protected readonly promesas = signal<PromesaResumen[]>([]);
  protected readonly demograficos = signal<DemograficoResumen[]>([]);
  protected readonly negociaciones = signal<NegociacionResumen[]>([]);
  protected readonly agenda = signal<AgendaResumen[]>([]);
  protected readonly calculo = signal<{ montoFinal: number; abono: number; total: number } | null>(null);
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);

  protected agendaForm: SolicitudAgenda = this.nuevaAgenda();
  protected negociacion: SolicitudNegociacion = this.nuevaNegociacion();
  protected demografico: SolicitudActualizaDemografico = this.nuevoDemografico();
  protected nuevoTelefono = { numero: '', tipo: 'CELULAR', origen: 'Actualiza Información' };

  constructor() {
    void this.inicializar();
  }

  private async inicializar(): Promise<void> {
    this.cargando.set(true);
    try {
      await this.buscar();
      if (this.modo() === 'agendar-llamada') await this.cargarAgenda();
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar la herramienta.'), 6000);
    } finally {
      this.cargando.set(false);
    }
  }

  protected async buscar(): Promise<void> {
    try {
      this.cuentas.set(await this.gestion.consultarCuentas(this.filtro.trim() || undefined));
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron consultar las cuentas.'));
    }
  }

  protected async seleccionar(fila: CuentaResumen): Promise<void> {
    this.idCuenta.set(fila.idCuenta);
    await this.cargarDetalle();
  }

  private async cargarDetalle(): Promise<void> {
    const id = this.idCuenta();
    if (!id) return;
    try {
      const promesasBase: Promise<unknown>[] = [
        this.gestion.cuenta(id),
        this.gestion.telefonos(id),
        this.gestion.gestiones(id),
        this.gestion.promesas(id),
        this.gestion.demograficos(id),
      ];
      if (this.modo() === 'calculadora') promesasBase.push(this.herramientas.negociaciones(id));
      if (this.modo() === 'agendar-llamada') promesasBase.push(this.herramientas.agenda(id));

      const resultados = await Promise.all(promesasBase);
      this.cuenta.set(resultados[0] as CuentaDetalle);
      this.telefonos.set(resultados[1] as TelefonoResumen[]);
      this.gestiones.set(resultados[2] as GestionResumen[]);
      this.promesas.set(resultados[3] as PromesaResumen[]);
      const demograficos = resultados[4] as DemograficoResumen[];
      this.demograficos.set(demograficos);

      let desplazamiento = 5;
      if (this.modo() === 'calculadora') {
        this.negociaciones.set(resultados[desplazamiento++] as NegociacionResumen[]);
      }
      if (this.modo() === 'agendar-llamada') {
        this.agenda.set(resultados[desplazamiento++] as AgendaResumen[]);
      }

      const d = demograficos[0];
      this.demografico = {
        idCuenta: id,
        calle: d?.calle ?? '',
        colonia: d?.colonia ?? '',
        codigoPostal: d?.codigoPostal ?? '',
        delegacion: d?.delegacion ?? '',
        estado: d?.estado ?? '',
        telefono: d?.telefono ?? this.telefonos()[0]?.numero ?? '',
        email: d?.email ?? '',
      };
      this.agendaForm = this.nuevaAgenda(id, this.telefonos()[0]?.numero ?? '');
      this.negociacion = this.nuevaNegociacion(id, this.cuenta()?.saldo ?? 0);
      this.calculo.set(null);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo cargar el detalle de la cuenta.'));
    }
  }

  // -------------------------- Agendar llamada ------------------------------
  private async cargarAgenda(): Promise<void> {
    this.agenda.set(await this.herramientas.agenda());
  }

  protected async guardarAgenda(): Promise<void> {
    const id = this.idCuenta();
    if (!id || !this.agendaForm.fechaHora) {
      this.avisos.aviso('Selecciona una cuenta y captura la fecha.');
      return;
    }
    const solicitud: SolicitudAgenda = {
      ...this.agendaForm,
      idCuenta: id,
      fechaHora: new Date(this.agendaForm.fechaHora).toISOString(),
    };
    await this.ejecutar(
      () => this.herramientas.registrarAgenda(solicitud),
      'Llamada agendada.',
      async () => {
        this.agendaForm = this.nuevaAgenda(id, this.telefonos()[0]?.numero ?? '');
        this.agenda.set(await this.herramientas.agenda());
      },
    );
  }

  protected async cambiarEstatus(row: AgendaResumen, estatus: string): Promise<void> {
    await this.ejecutar(
      () => this.herramientas.cambiarEstatusAgenda(row.idAgenda, estatus),
      `Llamada ${estatus.toLowerCase()}.`,
      async () => {
        this.agenda.set(await this.herramientas.agenda());
      },
    );
  }

  // -------------------------- Calculadora ----------------------------------
  protected calcular(): void {
    const original = Number(this.negociacion.montoOriginal) || this.cuenta()?.saldo || 0;
    const descuento = Number(this.negociacion.porcentajeDescuento) || 0;
    const pagos = Math.max(1, Number(this.negociacion.numeroPagos) || 1);
    const montoFinal = Math.round((original * (1 - descuento / 100)) * 100) / 100;
    const abono = Math.round((montoFinal / pagos) * 100) / 100;
    this.negociacion.montoOriginal = original;
    this.negociacion.montoFinal = montoFinal;
    this.calculo.set({ montoFinal, abono, total: Math.round(abono * pagos * 100) / 100 });
  }

  protected async guardarNegociacion(): Promise<void> {
    const simulacion = this.calculo();
    const id = this.idCuenta();
    if (!id || !simulacion) {
      this.avisos.aviso('Simula primero la negociación.');
      return;
    }
    const solicitud: SolicitudNegociacion = {
      ...this.negociacion,
      idCuenta: id,
      montoFinal: simulacion.montoFinal,
      fechaPrimerPago: this.negociacion.fechaPrimerPago || null,
    };
    await this.ejecutar(
      () => this.herramientas.registrarNegociacion(solicitud),
      'Negociación guardada.',
      async () => {
        this.negociaciones.set(await this.herramientas.negociaciones(id));
      },
    );
  }

  // ----------------------- Actualiza información ---------------------------
  protected async guardarDemografico(): Promise<void> {
    const id = this.idCuenta();
    if (!id) {
      this.avisos.aviso('Selecciona una cuenta.');
      return;
    }
    await this.ejecutar(
      () => this.herramientas.actualizarDemografico({ ...this.demografico, idCuenta: id }),
      'Información actualizada.',
      async () => {
        this.demograficos.set(await this.gestion.demograficos(id));
      },
    );
  }

  protected async registrarTelefono(): Promise<void> {
    const id = this.idCuenta();
    if (!id || !this.nuevoTelefono.numero.trim()) {
      this.avisos.aviso('Captura un teléfono de 10 dígitos.');
      return;
    }
    if (this.nuevoTelefono.numero.replace(/\D/g, '').length !== 10) {
      this.avisos.aviso('EL TELEFONO DEBE SER DE 10 DIGITOS');
      return;
    }
    await this.ejecutar(
      () => this.gestion.registrarTelefono(id, this.nuevoTelefono),
      'Teléfono agregado.',
      async () => {
        this.nuevoTelefono = { numero: '', tipo: 'CELULAR', origen: 'Actualiza Información' };
        this.telefonos.set(await this.gestion.telefonos(id));
      },
    );
  }

  private async ejecutar(
    accion: () => Promise<{ mensaje: string }>,
    mensaje: string,
    despues: () => Promise<void>,
    recalcularCuentas = true,
  ): Promise<void> {
    if (this.guardando()) return;
    this.guardando.set(true);
    try {
      const r = await accion();
      this.avisos.exito(r.mensaje || mensaje, 4000);
      await despues();
      if (recalcularCuentas) await this.buscar();
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo guardar.'), 6000);
    } finally {
      this.guardando.set(false);
    }
  }

  private nuevaAgenda(idCuenta = 0, telefono = ''): SolicitudAgenda {
    return {
      idCuenta,
      fechaHora: this.localIso(new Date(Date.now() + 3600000)),
      telefono,
      asunto: '',
    };
  }

  private nuevaNegociacion(idCuenta = 0, saldo = 0): SolicitudNegociacion {
    return {
      idCuenta,
      tipoNegociacion: 'DESCUENTO',
      tipoPago: 'PLAN DE PAGOS',
      montoOriginal: Math.round(saldo * 100) / 100,
      porcentajeDescuento: 0,
      montoFinal: Math.round(saldo * 100) / 100,
      numeroPagos: 1,
      fechaPrimerPago: new Date().toISOString().slice(0, 10),
      comentario: '',
    };
  }

  private nuevoDemografico(): SolicitudActualizaDemografico {
    return {
      idCuenta: 0,
      calle: '',
      colonia: '',
      codigoPostal: '',
      delegacion: '',
      estado: '',
      telefono: '',
      email: '',
    };
  }

  private localIso(fecha: Date): string {
    return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  private mensaje(e: unknown, alterno: string): string {
    if (e instanceof HttpErrorResponse) return e.error?.title ?? e.error?.message ?? alterno;
    return alterno;
  }
}
