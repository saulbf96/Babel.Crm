/**
 * Acceso de una persona = permisos de su PERFIL. Antes (hasta 01/12/2026) se podían dar o quitar permisos
 * a una persona aparte de su perfil; esos "ajustes" viejos se respetan hasta que se quiten o se cambie el perfil.
 */
export interface AjustesPrevios {
  /** Títulos de lo que tiene DE MÁS respecto a su perfil. */
  extras: string[];
  /** Títulos de lo que tiene DE MENOS respecto a su perfil. */
  quitados: string[];
}

export function ajustesPrevios(
  efectivos: readonly string[],
  delPerfil: readonly string[],
  opciones: readonly { clave: string; titulo: string }[],
): AjustesPrevios {
  const titulo = (c: string) => opciones.find((o) => o.clave === c)?.titulo ?? c;
  const perfil = new Set(delPerfil.filter((c) => c !== 'inicio'));
  const tiene = new Set(efectivos.filter((c) => c !== 'inicio'));
  return {
    extras: [...tiene].filter((c) => !perfil.has(c)).map(titulo).sort(),
    quitados: [...perfil].filter((c) => !tiene.has(c)).map(titulo).sort(),
  };
}
