import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router, UrlTree } from '@angular/router';
import { Perfil } from './sesion.models';
import { SesionService } from './sesion.service';

/** Login con el aviso "Tu sesión expiró. Vuelve a iniciar sesión." (10/12/2026). */
export const ACCESO_SESION_EXPIRADA = '/acceso?expiro=1';

/** Abrir la app "normal" (raíz o Inicio) sin sesión no es una sesión expirada: login sin aviso. */
const esEntradaNormal = (url: string) => ['', '/', '/inicio'].includes(url.split(/[?#]/)[0]);

/** Exige sesión iniciada; si no hay, manda al login (con aviso si pegó la dirección de una pantalla). */
export const sesionGuard: CanActivateFn = (_ruta, estado) =>
  inject(SesionService).autenticado()
  || inject(Router).parseUrl(esEntradaNormal(estado.url) ? '/acceso' : ACCESO_SESION_EXPIRADA);

/**
 * Entró por dirección (URL) a una pantalla que no le toca (10/12/2026, decisión del usuario):
 * sin sesión, al login con el aviso; CON sesión, se le cierra la sesión (igual que "Salir", suelta la
 * cuenta abierta) y va al login con el mismo aviso. Ya no existe la página "Acceso denegado".
 */
function sinAcceso(): UrlTree | Promise<UrlTree> {
  const sesion = inject(SesionService);
  const router = inject(Router);
  const destino = router.parseUrl(ACCESO_SESION_EXPIRADA);
  if (!sesion.autenticado()) return destino;
  // Primero tiene que cambiar su contraseña: ahí se le manda, SIN cerrarle la sesión (Angular corre también los
  // guardias de la ruta hija aunque gane el del padre, y cerrar aquí lo sacaría del cambio de contraseña).
  if (sesion.debeCambiarContrasena()) return router.parseUrl('/cambiar-contrasena');
  // Auditoría: queda la pantalla que quiso abrir.
  const pantalla = router.getCurrentNavigation()?.extractedUrl.toString() ?? '';
  return sesion.cerrarSesion('SIN_PERMISO_URL', `Quiso abrir ${pantalla} sin permiso.`).then(() => destino, () => destino);
}

/** Si el usuario debe cambiar su contraseña, lo fuerza a esa pantalla antes de usar el CRM. */
export const cambioContrasenaGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  if (!sesion.autenticado()) return inject(Router).parseUrl('/acceso');
  return sesion.debeCambiarContrasena() ? inject(Router).parseUrl('/cambiar-contrasena') : true;
};

/** Protege la pantalla de cambio: solo se entra con sesión y con el cambio pendiente. */
export const requiereCambioGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  if (!sesion.autenticado()) return inject(Router).parseUrl('/acceso');
  return sesion.debeCambiarContrasena() ? true : inject(Router).parseUrl('/inicio');
};

/** Quien tiene Gestión entra directo ahí (la bienvenida se ve en esa pantalla); los demás, a Inicio. */
export const inicioGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  return !sesion.tienePermiso('gestion-nueva') || inject(Router).parseUrl('/gestion/nueva');
};

/**
 * Oculta rutas a quien no tiene el permiso (opción de menú). Solo experiencia de usuario:
 * la API valida el mismo permiso con [Permiso("…")].
 */
export function permisoGuard(...claves: string[]): CanMatchFn {
  return () => {
    const sesion = inject(SesionService);
    return claves.some((c) => sesion.tienePermiso(c)) || sinAcceso();
  };
}

/**
 * Oculta rutas a quien no tiene el perfil. Es solo para la experiencia de usuario:
 * la autorización real la valida siempre la API.
 */
export function perfilGuard(...perfiles: Perfil[]): CanMatchFn {
  return () => {
    const sesion = inject(SesionService);
    return perfiles.some((perfil) => sesion.tienePerfil(perfil)) || sinAcceso();
  };
}
