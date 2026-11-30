import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { PAGINADOR_EN_ESPANOL, Paginacion, TAMANOS_PAGINA } from '../../shared/paginacion/paginacion';
import { SesionService } from '../../core/sesion/sesion.service';
import { UsuarioAdmin } from '../../core/usuarios/usuarios.models';
import { UsuariosService } from '../../core/usuarios/usuarios.service';
import { CredencialesDialogo } from '../../shared/credenciales/credenciales-dialogo';
import { MatDialog } from '@angular/material/dialog';

/** Minúsculas y sin acentos, para buscar sin importar cómo se escriba. */
function normalizar(texto: string): string {
  return (texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Administración de usuarios del Administrador (bloquear / desbloquear / restablecer contraseña), por campaña. */
@Component({
  selector: 'app-usuarios',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressBarModule,
    MatTableModule,
    MatPaginatorModule,
  ],
  providers: [PAGINADOR_EN_ESPANOL],
  templateUrl: './usuarios.html',
  styleUrl: './usuarios.css',
})
export class Usuarios {
  private readonly servicio = inject(UsuariosService);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(MatSnackBar);
  private readonly dialogo = inject(MatDialog);
  /** Nadie se restablece a sí mismo. */
  protected readonly usuarioSesion = this.sesion.usuario;

  protected readonly cartera = this.sesion.cartera;
  /** ROOT ve y opera a todos los usuarios, de todas las campañas. */
  protected readonly esRoot = this.sesion.esRoot;
  /** Búsqueda en tiempo real: usuario, empleado, puesto o campaña. */
  protected readonly buscar = signal('');
  protected readonly cargando = signal(false);
  protected readonly soloBloqueados = signal(false);
  protected readonly usuarios = signal<UsuarioAdmin[]>([]);
  protected readonly columnas = computed(() =>
    this.esRoot()
      ? ['num', 'usuario', 'empleado', 'puesto', 'campana', 'estatus', 'acciones']
      : ['num', 'usuario', 'empleado', 'puesto', 'estatus', 'acciones'],
  );
  protected readonly filtrados = computed(() => {
    const palabras = normalizar(this.buscar()).split(/\s+/).filter(Boolean);
    if (!palabras.length) return this.usuarios();
    return this.usuarios().filter((u) => {
      const t = normalizar([u.usuario, u.empleado, u.puesto, u.cartera].join(' '));
      return palabras.every((p) => t.includes(p));
    });
  });
  protected readonly pag = new Paginacion(this.filtrados);
  protected readonly tamanos = TAMANOS_PAGINA;

  constructor() {
    this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.usuarios.set(await this.servicio.consultar(this.soloBloqueados()));
    } catch {
      this.avisos.open('No se pudieron cargar los usuarios.', 'Cerrar', { duration: 4000 });
    } finally {
      this.cargando.set(false);
    }
  }

  /**
   * Un solo estatus por usuario, el que manda: Inactivo (baja) > Bloqueado > Cambio pendiente > Activo.
   * Un usuario inactivo no puede entrar, así que estar bloqueado o con cambio pendiente no importa.
   */
  protected estatus(u: UsuarioAdmin): { texto: string; clase: string } {
    if (!u.activo) return { texto: 'Inactivo', clase: 'chip no' };
    if (u.bloqueado) return { texto: 'Bloqueado', clase: 'chip alerta' };
    if (u.debeCambiarContrasena) return { texto: 'Cambio pendiente', clase: 'chip aviso' };
    return { texto: 'Activo', clase: 'chip ok' };
  }

  protected alternarSoloBloqueados(valor: boolean): void {
    this.soloBloqueados.set(valor);
    this.cargar();
  }

  protected desbloquear(u: UsuarioAdmin): Promise<void> {
    return this.accion(() => this.servicio.desbloquear(u.idUsuario), `${u.usuario} desbloqueado.`);
  }

  /** Restablecer: confirma, genera una temporal ÚNICA y la muestra (la ventana no se cierra sola). */
  protected restablecer(u: UsuarioAdmin): void {
    this.dialogo
      .open(CredencialesDialogo, {
        data: {
          titulo: 'Restablecer contraseña',
          nombre: u.empleado || u.usuario,
          usuario: u.usuario,
          pregunta: `Se generará una contraseña temporal nueva para ${u.usuario}, se desbloqueará y deberá cambiarla al entrar. La anterior dejará de funcionar.`,
          obtener: () => this.servicio.restablecer(u.idUsuario),
        },
        width: '520px',
        maxWidth: '95vw',
        disableClose: true,
        autoFocus: false,
      })
      .afterClosed()
      .subscribe(() => void this.cargar());
  }

  protected bloquear(u: UsuarioAdmin): Promise<void> {
    return this.accion(() => this.servicio.bloquear(u.idUsuario), `${u.usuario} bloqueado.`);
  }

  private async accion(fn: () => Promise<void>, exito: string): Promise<void> {
    try {
      await fn();
      this.avisos.open(exito, 'Cerrar', { duration: 3000 });
      await this.cargar();
    } catch {
      this.avisos.open('No se pudo completar la acción.', 'Cerrar', { duration: 4000 });
    }
  }
}
