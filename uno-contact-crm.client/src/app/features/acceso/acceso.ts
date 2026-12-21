import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormGroupDirective, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';

/** Inicio de sesión con usuario y contraseña de BABEL (equivale a FRM_ACCESO). */
@Component({
  selector: 'app-acceso',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './acceso.html',
  styleUrl: './acceso.css',
})
export class Acceso {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);

  /** Llegó porque se le venció la sesión o entró por dirección a algo que no le toca (?expiro=1). */
  protected readonly sesionExpirada = signal(inject(ActivatedRoute).snapshot.queryParamMap.has('expiro'));

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly verContrasena = signal(false);

  /** Frases de la marca que rotan bajo el logo (tomadas de 1csb.mx). */
  protected static readonly FRASES = [
    'Comunicación multicanal en un solo lugar',
    'La fidelización de tus clientes comienza aquí',
    'Atención efectiva las 24 horas, los 365 días del año',
    'Pasión · Determinación · Motivación',
    'Desde 2007, la mejor experiencia de atención',
  ];
  private readonly indiceFrase = signal(0);
  protected readonly frase = computed(() => Acceso.FRASES[this.indiceFrase()]);
  /** true mientras la frase se desvanece para cambiar a la siguiente. */
  protected readonly cambiandoFrase = signal(false);

  constructor() {
    // Cada 3 s: se desvanece (0.5 s), cambia y vuelve a aparecer.
    let salida: ReturnType<typeof setTimeout> | undefined;
    const ciclo = setInterval(() => {
      this.cambiandoFrase.set(true);
      salida = setTimeout(() => {
        this.indiceFrase.update((i) => (i + 1) % Acceso.FRASES.length);
        this.cambiandoFrase.set(false);
      }, 500);
    }, 3000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(ciclo);
      clearTimeout(salida);
    });
  }
  /** Usuario que el servidor reportó bloqueado: mientras siga escrito, no se deja capturar contraseña ni entrar. */
  protected readonly bloqueado = signal<string | null>(null);
  /** Para limpiar también la marca de "enviado" (si no, la contraseña vacía sale en rojo). */
  private readonly formDirectiva = viewChild(FormGroupDirective);

  protected readonly formulario = inject(NonNullableFormBuilder).group({
    usuario: ['', [Validators.required, Validators.maxLength(50)]],
    // BABEL: la contraseña admite máximo 30 caracteres (FRM_ACCESO, TXT_CLAVE.MaxLength = 30).
    contrasena: ['', [Validators.required, Validators.maxLength(30)]],
  });

  /** El usuario se escribe en mayúsculas. Si cambia a otro usuario, se libera el bloqueo de la pantalla. */
  protected aMayusculas(): void {
    const control = this.formulario.controls.usuario;
    control.setValue(control.value.toUpperCase(), { emitEvent: false });
    const bloqueado = this.bloqueado();
    if (bloqueado && control.value.trim() !== bloqueado) {
      this.bloqueado.set(null);
      this.error.set(null);
      this.formulario.controls.contrasena.enable();
    }
  }

  protected async entrar(): Promise<void> {
    if (this.bloqueado() || this.formulario.invalid || this.enviando()) {
      this.formulario.markAllAsTouched();
      return;
    }

    this.enviando.set(true);
    this.error.set(null);
    this.sesionExpirada.set(false);
    const { usuario, contrasena } = this.formulario.getRawValue();
    try {
      const resultado = await this.sesion.iniciarSesion(usuario.trim(), contrasena);
      this.formulario.reset();
      // Si trae cambio de contraseña pendiente, se fuerza esa pantalla (FRM_CAMBIOPASS).
      await this.router.navigateByUrl(resultado.debeCambiarContrasena ? '/cambiar-contrasena' : '/inicio');
    } catch (e) {
      this.error.set(this.mensajeDeError(e));
      // Se limpia la contraseña sin marcarla en rojo ("Escribe tu contraseña"): el aviso real es el de arriba.
      this.formDirectiva()?.resetForm({ usuario, contrasena: '' });
      // Bloqueado: se deshabilitan contraseña y botón (también tras refrescar, en cuanto el servidor lo diga).
      if (e instanceof HttpErrorResponse && e.status === 401 && e.error?.bloqueado) {
        this.bloqueado.set(usuario.trim().toUpperCase());
        this.formulario.controls.contrasena.disable();
      }
    } finally {
      this.enviando.set(false);
    }
  }

  private mensajeDeError(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 401) return e.error?.title ?? 'Usuario y/o contraseña incorrectos.';
      if (e.status === 429) return 'Demasiados intentos. Espera un minuto y vuelve a intentar.';
    }
    return 'No hay comunicación con el servidor. Intenta de nuevo.';
  }
}
