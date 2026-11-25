/**
 * Sesión del navegador.
 *
 * Vive en su propio módulo para que las páginas no dependan del componente raíz: un import de
 * tipo también crea una arista en el grafo de dependencias.
 */
export interface Sesion {
  token: string;
  tenant: string;
  /** Identificador del usuario: las rutas con contexto de desarrollo lo exigen. */
  userId: string;
}

const CLAVE = "aurea.sesion";

export function leerSesion(): Sesion | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return null;
    const datos = JSON.parse(crudo) as Partial<Sesion>;
    if (
      typeof datos.token !== "string" ||
      typeof datos.tenant !== "string" ||
      typeof datos.userId !== "string"
    ) {
      return null;
    }
    return { token: datos.token, tenant: datos.tenant, userId: datos.userId };
  } catch {
    return null;
  }
}

export function guardarSesion(sesion: Sesion): void {
  sessionStorage.setItem(CLAVE, JSON.stringify(sesion));
}

export function borrarSesion(): void {
  sessionStorage.removeItem(CLAVE);
}
