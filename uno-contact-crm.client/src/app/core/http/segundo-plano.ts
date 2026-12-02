import { HttpContextToken } from '@angular/common/http';

/**
 * Petición automática (el usuario no la pidió, p. ej. el latido de Gestión): si falla no se abre ventana de error,
 * porque taparía la captura cada vez que se repite. La sesión terminada (401) sí se avisa siempre.
 */
export const EN_SEGUNDO_PLANO = new HttpContextToken<boolean>(() => false);
