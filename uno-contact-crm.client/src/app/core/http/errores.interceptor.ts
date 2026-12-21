import { AvisosService } from '../../shared/avisos/avisos.service';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { ACCESO_SESION_EXPIRADA } from '../sesion/perfil.guard';
import { SesionService } from '../sesion/sesion.service';
import { rutaApi } from './ruta-api';
import { EN_SEGUNDO_PLANO } from './segundo-plano';

const MENSAJES: Record<number, string> = {
  0: 'No hay comunicación con el servidor.',
  403: 'No tienes permiso para realizar esta acción.',
  404: 'No se encontró la información solicitada.',
  413: 'El archivo es demasiado grande.',
  429: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
};

/**
 * - Agrega el encabezado anti-CSRF que exige la API en las peticiones que modifican datos.
 * - Si la sesión vence (401), regresa al login con el aviso "Tu sesión expiró".
 * - Muestra un aviso entendible; el detalle técnico se queda en la bitácora del servidor.
 */
export const erroresInterceptor: HttpInterceptorFn = (req, next) => {
  const avisos = inject(AvisosService);
  const router = inject(Router);
  const sesion = inject(SesionService);

  const peticion = req.url.startsWith('/api')
    ? req.clone({ url: rutaApi(req.url), setHeaders: { 'X-UnoContact-Crm': '1' } })
    : req;

  return next(peticion).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        const esAcceso = req.url.startsWith('/api/acceso') || req.url === '/api/sesion';
        if (error.status === 401 && !esAcceso) {
          // Con sesión abierta = se le venció: login con aviso. Sin sesión (ya salió) = petición atrasada: nada.
          const teniaSesion = sesion.autenticado();
          sesion.limpiar();
          if (teniaSesion && !router.url.startsWith('/acceso')) void router.navigateByUrl(ACCESO_SESION_EXPIRADA);
        } else if (!esAcceso && error.status !== 400 && !req.context.get(EN_SEGUNDO_PLANO)) {
          // 400 = regla de negocio con mensaje propio (title): cada pantalla lo muestra en su ventana;
          // aquí solo los errores generales, para no encimar dos ventanas.
          const mensaje = MENSAJES[error.status] ?? 'Ocurrió un error. Intenta de nuevo o repórtalo a sistemas.';
          avisos.error(mensaje, 6000);
        }
      }
      return throwError(() => error);
    }),
  );
};
