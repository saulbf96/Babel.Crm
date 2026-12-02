import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { Cartera } from '../../core/catalogos/catalogos.models';
import { CatalogosService } from '../../core/catalogos/catalogos.service';
import { EN_SEGUNDO_PLANO } from '../../core/http/segundo-plano';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { fechaLocal } from '../gestion/gestion-reglas';
import { DIAS, EdicionPrograma, errorPrograma, textoCuando, textoHorario, textoPerfiles } from './recesos-programados-reglas';

interface Programado {
  idProgramado: number;
  idCartera: number;
  campana: string;
  idTipoReceso: number;
  tipoReceso: string;
  horaInicio: string;
  horaFin: string;
  fecha: string | null;
  dias: number | null;
  activo: boolean;
  usuario: string;
  estado: 'EN_CURSO' | 'TERMINADO' | 'VENCIDO' | 'ACTIVO' | 'INACTIVO';
  personas: number;
  todos: boolean;
  perfiles: number[];
}

interface Perfil {
  idPerfil: number;
  nombre: string;
  activo: boolean;
  permisos: string[];
}

interface Persona {
  idReceso: number;
  nombre: string;
  inicio: string;
}

interface Tipo {
  idTipoReceso: number;
  nombre: string;
  activo: boolean;
}

const ESTADOS: Record<Programado['estado'], string> = {
  EN_CURSO: 'En curso',
  TERMINADO: 'Terminado por hoy',
  VENCIDO: 'Ya pasó',
  ACTIVO: 'Activo',
  INACTIVO: 'Inactivo',
};

const URL = '/api/configuracion/recesos-programados';

/**
 * Configuración → Recesos → Programados (02/12/2026): a la hora se activa a los perfiles elegidos de la campaña y no
 * pueden regresar antes. Cada quien programa en sus campañas. Mismo patrón de Configuración: Nuevo / Editar con Guardar.
 */
@Component({
  selector: 'app-recesos-programados',
  imports: [DatePipe, FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './recesos-programados.html',
  styleUrl: './configuracion.css',
})
export class RecesosProgramados implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly catalogos = inject(CatalogosService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);

  protected readonly diasSemana = DIAS;
  protected readonly textoCuando = textoCuando;
  protected readonly textoHorario = textoHorario;
  protected readonly hoy = fechaLocal(new Date());

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly lista = signal<Programado[]>([]);
  protected readonly campanas = signal<Cartera[]>([]);
  protected readonly tipos = signal<Tipo[]>([]);
  protected readonly perfiles = signal<Perfil[]>([]);
  protected readonly edicion = signal<EdicionPrograma | null>(null);
  /** Qué se está confirmando: eliminar o terminar para todos. */
  protected readonly confirmar = signal<{ id: number; que: 'eliminar' | 'terminar' } | null>(null);
  /** Programado con la lista de personas abierta. */
  protected readonly verPersonas = signal<number | null>(null);
  protected readonly personas = signal<Persona[]>([]);

  constructor() {
    // Para ver empezar, terminar y cuánta gente está, sin recargar.
    const reloj = setInterval(() => void this.refrescar(), 20_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
  }

  ngOnInit(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [lista, catalogos, tipos, perfiles] = await Promise.all([
        firstValueFrom(this.http.get<Programado[]>(URL)),
        this.catalogos.consultar(),
        firstValueFrom(this.http.get<Tipo[]>('/api/configuracion/tipos-receso')),
        firstValueFrom(this.http.get<Perfil[]>('/api/configuracion/perfiles')),
      ]);
      this.lista.set(lista);
      this.campanas.set(catalogos.carteras);
      this.tipos.set(tipos.filter((t) => t.activo));
      this.perfiles.set(perfiles);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudieron cargar los recesos programados.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private async refrescar(): Promise<void> {
    if (this.cargando() || this.guardando()) return;
    try {
      const context = new HttpContext().set(EN_SEGUNDO_PLANO, true);
      const [lista, perfiles] = await Promise.all([
        firstValueFrom(this.http.get<Programado[]>(URL, { context })),
        firstValueFrom(this.http.get<Perfil[]>('/api/configuracion/perfiles', { context })),
      ]);
      if (this.guardando()) return; // ya viene una lista más nueva
      this.lista.set(lista);
      this.perfiles.set(perfiles); // otro administrador pudo crear, renombrar o eliminar un perfil
      const abierto = this.verPersonas();
      if (abierto === null) return;
      if (lista.find((p) => p.idProgramado === abierto)?.estado !== 'EN_CURSO') this.verPersonas.set(null);
      else this.personas.set(await firstValueFrom(this.http.get<Persona[]>(`${URL}/${abierto}/personas`, { context })));
    } catch {
      /* se intenta en la siguiente vuelta */
    }
  }

  protected nuevo(): void {
    this.confirmar.set(null);
    const actual = this.sesion.sesion()?.idCartera;
    this.edicion.set({
      id: null,
      idCartera: this.campanas().find((c) => c.idCartera === actual)?.idCartera ?? 0,
      idTipoReceso: this.tipos().find((t) => t.nombre.toLowerCase() === 'comida')?.idTipoReceso ?? 0,
      horaInicio: '',
      horaFin: '',
      modo: 'semana',
      fecha: this.hoy,
      dias: 31,
      activo: true,
      todos: false,
      perfiles: this.perfiles().filter((p) => p.activo && p.nombre.toLowerCase() === 'gestor').map((p) => p.idPerfil),
    });
  }

  protected editar(p: Programado): void {
    this.confirmar.set(null);
    this.edicion.set({
      id: p.idProgramado,
      idCartera: p.idCartera,
      idTipoReceso: p.idTipoReceso,
      horaInicio: p.horaInicio,
      horaFin: p.horaFin,
      modo: p.fecha ? 'fecha' : 'semana',
      fecha: p.fecha ?? this.hoy,
      dias: p.dias ?? 31,
      activo: p.activo,
      todos: p.todos,
      perfiles: [...p.perfiles],
    });
  }

  protected cancelar(): void {
    this.edicion.set(null);
  }

  protected async guardar(): Promise<void> {
    const e = this.edicion();
    if (!e || this.guardando()) return;
    const error = errorPrograma(e, fechaLocal(new Date()));
    if (error) return this.avisos.aviso(error);
    const listo = await this.cambiar(
      () =>
        firstValueFrom(
          this.http.post<Programado[]>(URL, {
            idProgramado: e.id,
            idCartera: e.idCartera,
            idTipoReceso: e.idTipoReceso,
            horaInicio: e.horaInicio.slice(0, 5),
            horaFin: e.horaFin.slice(0, 5),
            fecha: e.modo === 'fecha' ? e.fecha : null,
            dias: e.modo === 'semana' ? e.dias : null,
            activo: e.activo,
            todos: e.todos,
            perfiles: e.todos ? [] : e.perfiles,
          }),
        ),
      e.id === null ? 'Receso programado.' : 'Receso programado actualizado.',
      'No se pudo guardar el receso programado.',
    );
    if (listo) this.edicion.set(null);
  }

  protected async eliminar(p: Programado): Promise<void> {
    const listo = await this.cambiar(
      () => firstValueFrom(this.http.delete<Programado[]>(`${URL}/${p.idProgramado}`)),
      'Receso programado eliminado.',
      'No se pudo eliminar.',
    );
    if (listo && this.edicion()?.id === p.idProgramado) this.edicion.set(null);
  }

  protected async terminar(p: Programado): Promise<void> {
    const listo = await this.cambiar(
      () => firstValueFrom(this.http.post<Programado[]>(`${URL}/${p.idProgramado}/terminar`, {})),
      `Receso terminado en ${p.campana}. Todos regresan en unos segundos.`,
      'No se pudo terminar el receso.',
    );
    if (listo) this.verPersonas.set(null);
  }

  protected async alternarPersonas(p: Programado): Promise<void> {
    if (this.verPersonas() === p.idProgramado) return this.verPersonas.set(null);
    try {
      this.personas.set(await firstValueFrom(this.http.get<Persona[]>(`${URL}/${p.idProgramado}/personas`)));
      this.verPersonas.set(p.idProgramado);
    } catch (e) {
      this.avisos.error(this.mensaje(e, 'No se pudo consultar quién está en el receso.'));
    }
  }

  protected async liberar(p: Programado, persona: Persona): Promise<void> {
    const listo = await this.cambiar(
      () => firstValueFrom(this.http.post<Programado[]>(`${URL}/${p.idProgramado}/terminar?idReceso=${persona.idReceso}`, {})),
      `${persona.nombre} regresa en unos segundos.`,
      'No se pudo terminar su receso.',
    );
    if (listo) this.personas.update((l) => l.filter((x) => x.idReceso !== persona.idReceso));
  }

  protected tieneDia(e: EdicionPrograma, valor: number): boolean {
    return (e.dias & valor) !== 0;
  }

  protected alternarDia(e: EdicionPrograma, valor: number): void {
    e.dias ^= valor;
  }

  protected aQuien(p: Programado): string {
    return textoPerfiles(p.todos, p.perfiles, this.perfiles());
  }

  /** Los activos, y los que ya estaban elegidos aunque se hayan desactivado. */
  protected perfilesElegibles(e: EdicionPrograma): Perfil[] {
    return this.perfiles().filter((p) => p.activo || e.perfiles.includes(p.idPerfil));
  }

  protected alternarPerfil(e: EdicionPrograma, id: number): void {
    e.perfiles = e.perfiles.includes(id) ? e.perfiles.filter((x) => x !== id) : [...e.perfiles, id];
  }

  /** Perfiles elegidos que entran a Configuración: mientras estén en el receso no podrán terminarlo antes. */
  protected seBloquean(e: EdicionPrograma): string {
    return this.perfilesElegibles(e)
      .filter((p) => (e.todos || e.perfiles.includes(p.idPerfil)) && p.permisos.includes('configuracion'))
      .map((p) => p.nombre)
      .join(', ');
  }

  protected textoEstado(p: Programado): string {
    return ESTADOS[p.estado];
  }

  private async cambiar(accion: () => Promise<Programado[]>, exito: string, falla: string): Promise<boolean> {
    if (this.guardando()) return false;
    this.guardando.set(true);
    try {
      this.lista.set(await accion());
      this.avisos.exito(exito);
      return true;
    } catch (e) {
      this.avisos.error(this.mensaje(e, falla));
      return false;
    } finally {
      this.confirmar.set(null);
      this.guardando.set(false);
    }
  }

  private mensaje(e: unknown, porDefecto: string): string {
    return e instanceof HttpErrorResponse ? (e.error?.title ?? porDefecto) : porDefecto;
  }
}
