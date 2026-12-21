import { BreakpointObserver } from '@angular/cdk/layout';

/** Pantallas donde el menú lateral va encima del contenido (celular y tablet vertical). */
const ANCHO_COMPACTO = '(max-width: 959.98px)';
import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InactividadService, formatoReloj } from '../core/sesion/inactividad';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { agruparMenu, fusionarMenu, grupoDeRuta, guardarAbiertos, leerAbiertos, pestanasDeRuta, sinInicio } from './menu-grupos';
import { MatTabsModule } from '@angular/material/tabs';
import { SesionService } from '../core/sesion/sesion.service';
import { RecesoService } from '../core/herramientas/receso.service';
import { RecesoProgramadoService } from '../core/herramientas/receso-programado.service';
import { FinHorarioService } from '../core/sesion/fin-horario.service';
import { Calculadora } from './calculadora';
import { NotaRapida } from './nota-rapida';
import { SeguimientoCargasService } from '../core/cargas/seguimiento-cargas.service';

/** Estructura principal: barra superior y menú lateral según los perfiles del usuario. */
@Component({
  selector: 'app-shell',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatListModule,
    MatSidenavModule,
    MatToolbarModule,
    MatTabsModule,
    MatTooltipModule,
    RouterLink,
    RouterOutlet,
    Calculadora,
    NotaRapida,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class Shell {
  protected readonly sesion = inject(SesionService);
  private readonly router = inject(Router);

  /** Reloj de inactividad: corre hacia abajo desde los minutos de su campaña y se reinicia con cualquier actividad. */
  protected readonly inactividad = inject(InactividadService);
  protected readonly receso = inject(RecesoService);
  protected readonly recesoProgramado = inject(RecesoProgramadoService);
  protected readonly finHorario = inject(FinHorarioService);
  private readonly cargas = inject(SeguimientoCargasService);
  protected readonly formatoReloj = formatoReloj;

  /** Hora actual (reloj normal), se refresca cada segundo. */
  private readonly ahora = signal(new Date());
  private static readonly FORMATO_HORA = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: true });
  private static readonly FORMATO_FECHA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  protected readonly horaActual = () => Shell.FORMATO_HORA.format(this.ahora());
  protected readonly fechaHoy = () => Shell.FORMATO_FECHA.format(this.ahora());

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.inactividad.iniciar(destroyRef);
    const id = setInterval(() => this.ahora.set(new Date()), 1000);
    destroyRef.onDestroy(() => clearInterval(id));
    // Solo quien gestiona tiene recesos (ROOT no es empleado). Si quedó uno abierto, se vuelve a mostrar.
    if (!this.sesion.esRoot()) {
      // Fin de horario: avisa 5 min antes y cierra al terminar (si está ocupado, al guardar).
      void this.finHorario.iniciar();
      destroyRef.onDestroy(() => this.finHorario.detener());
      const gestiona = this.sesion.menu().some((o) => o.clave === 'gestion-nueva');
      // El programado le puede tocar a cualquier perfil. Va primero: si está en uno, manda sobre el normal.
      void this.recesoProgramado.iniciar().then(() => (gestiona ? this.receso.cargar() : undefined));
      destroyRef.onDestroy(() => this.recesoProgramado.detener());
      // Cada campaña puede tener sus recesos: al cambiarse, se traen los de la nueva.
      if (gestiona) {
        let campana = this.sesion.sesion()?.idCartera;
        effect(() => {
          const nueva = this.sesion.sesion()?.idCartera;
          if (nueva === undefined || nueva === campana) return;
          campana = nueva;
          void this.receso.cargarTipos();
        });
      }
    }
    // Si dejó una carga de asignaciones sin terminar, se sigue desde cualquier pantalla.
    if (this.sesion.tienePermiso('carga-asignaciones')) void this.cargas.retomar();
  }

  // ---------- Menú con grupos que se abren y cierran (30/11/2026) ----------
  protected readonly secciones = computed(() => agruparMenu(fusionarMenu(sinInicio(this.sesion.menu()))));
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** Grupos abiertos. La primera vez (nada guardado) todos abiertos, como antes. */
  private readonly abiertos = signal<Set<string>>(
    leerAbiertos(typeof localStorage === 'undefined' ? null : localStorage) ?? new Set(this.gruposDelMenu()),
  );

  /** Grupo de la pantalla actual: su título se resalta aunque esté cerrado. */
  protected readonly grupoActual = computed(() => grupoDeRuta(this.sesion.menu(), this.url()));
  /** Pestañas arriba de la pantalla (Empleados: Consulta · Alta · Bajas…); null = no aplica. */
  protected readonly pestanas = computed(() => pestanasDeRuta(this.sesion.menu(), this.url()));

  /** ¿Esta opción del menú es la de la pantalla actual? (las opciones juntas tienen varias rutas). */
  protected opcionActiva(o: { ruta: string; rutas?: string[] }): boolean {
    const ruta = this.url().split(/[?#]/)[0];
    return (o.rutas ?? [o.ruta]).some((r) => ruta === r || ruta.startsWith(r + '/'));
  }

  protected rutaActiva(r: string): boolean {
    const ruta = this.url().split(/[?#]/)[0];
    return ruta === r || ruta.startsWith(r + '/');
  }

  protected abierto(grupo: string): boolean {
    return this.abiertos().has(grupo);
  }

  protected alternarGrupo(grupo: string): void {
    const nuevo = new Set(this.abiertos());
    if (!nuevo.delete(grupo)) nuevo.add(grupo);
    this.abiertos.set(nuevo);
    guardarAbiertos(typeof localStorage === 'undefined' ? null : localStorage, nuevo);
  }

  private gruposDelMenu(): string[] {
    return agruparMenu(this.sesion.menu()).map((s) => s.grupo).filter((g): g is string => !!g);
  }

  /** El grupo de la pantalla actual se abre solo, para que la opción no quede escondida. */
  private readonly abrirGrupoActual = effect(() => {
    const grupo = grupoDeRuta(this.sesion.menu(), this.url());
    if (grupo && !this.abiertos().has(grupo)) {
      const nuevo = new Set(this.abiertos()).add(grupo);
      this.abiertos.set(nuevo);
      guardarAbiertos(typeof localStorage === 'undefined' ? null : localStorage, nuevo);
    }
  });

  protected readonly esMovil = toSignal(
    // Hasta 959 px (celular y tablet vertical) el menú va encima y cerrado; desde ahí, fijo a un lado (15/12/2026).
    inject(BreakpointObserver).observe(ANCHO_COMPACTO).pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Nota flotante (botón Notas junto al reloj): vive aquí, fuera de las rutas. */
  protected readonly nota = viewChild(NotaRapida);
  /** Calculadora flotante (botón junto a Notas). */
  protected readonly calculadora = viewChild(Calculadora);

  protected async salir(): Promise<void> {
    // Cerrar sesión NO termina el receso: sigue contando en el servidor y al volver a entrar
    // reaparece con el tiempo completo (si no, salir y entrar borraba el tiempo fuera).
    this.recesoProgramado.detener();
    this.finHorario.detener();
    this.receso.olvidar();
    this.inactividad.detener();
    await this.nota()?.guardarAlSalir();
    await this.sesion.cerrarSesion();
    await this.router.navigateByUrl('/acceso');
  }
}
