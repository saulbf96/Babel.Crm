/**
 * Carpeta donde está publicada la app (en IIS: https://servidor/UnoContactCrm/), tomada del <base href>.
 * En desarrollo es "/" y queda vacía. Las llamadas se escriben '/api/...' y aquí se les antepone la carpeta.
 */
const CARPETA = new URL(document.baseURI).pathname.replace(/\/+$/, '');

export function rutaApi(url: string): string {
  return url.startsWith('/api') ? CARPETA + url : url;
}
