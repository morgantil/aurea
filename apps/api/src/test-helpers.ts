/**
 * Utilidades compartidas por las pruebas de aceptación.
 *
 * Las rutas de negocio ya no aceptan `x-user-id` sin una sesión real detrás (ver el guardián de
 * sesión en `server.ts`): hace falta un usuario y un login de verdad antes de poder probar
 * cualquier otro módulo.
 */
import type { FastifyInstance } from "fastify";

export interface SesionDePrueba {
  tenantId: string;
  userId: string;
  token: string;
  headers: { "x-tenant-id": string; "x-user-id": string; authorization: string };
}

/**
 * Da de alta el primer usuario del negocio (bootstrap, queda administrador) e inicia sesión.
 * Devuelve los headers ya armados para pegarle a cualquier ruta protegida.
 */
export async function crearSesionDePrueba(
  app: FastifyInstance,
  tenantId: string,
): Promise<SesionDePrueba> {
  const email = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.aurea`;
  const password = "Pr#ueba-de-aceptacion-12345";
  const fullName = "Admin de prueba";

  const alta = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers: { "x-tenant-id": tenantId },
    payload: { email, fullName, password },
  });
  if (alta.statusCode !== 201) {
    throw new Error(`crearSesionDePrueba: no se pudo crear el usuario (${alta.body})`);
  }
  const userId = (alta.json() as { userId: string }).userId;

  const login = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "x-tenant-id": tenantId },
    payload: { email, password },
  });
  if (login.statusCode !== 200) {
    throw new Error(`crearSesionDePrueba: no se pudo iniciar sesión (${login.body})`);
  }
  const token = (login.json() as { token: string }).token;

  return {
    tenantId,
    userId,
    token,
    headers: {
      "x-tenant-id": tenantId,
      "x-user-id": userId,
      authorization: `Bearer ${token}`,
    },
  };
}

/**
 * Crea un segundo usuario del mismo negocio, sin ningún rol asignado.
 *
 * Necesita una sesión de administrador (`admin`) para darlo de alta. Sirve para probar que el
 * guardián de permisos rechaza a alguien autenticado pero sin el permiso concreto.
 */
export async function crearUsuarioSinPermisos(
  app: FastifyInstance,
  tenantId: string,
  admin: SesionDePrueba,
): Promise<SesionDePrueba> {
  const email = `sin-permisos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.aurea`;
  const password = "Pr#ueba-sin-permisos-12345";

  const alta = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers: admin.headers,
    payload: { email, fullName: "Sin Permisos", password },
  });
  if (alta.statusCode !== 201) {
    throw new Error(`crearUsuarioSinPermisos: no se pudo crear el usuario (${alta.body})`);
  }
  const userId = (alta.json() as { userId: string }).userId;

  const login = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers: { "x-tenant-id": tenantId },
    payload: { email, password },
  });
  if (login.statusCode !== 200) {
    throw new Error(`crearUsuarioSinPermisos: no se pudo iniciar sesión (${login.body})`);
  }
  const token = (login.json() as { token: string }).token;

  return {
    tenantId,
    userId,
    token,
    headers: {
      "x-tenant-id": tenantId,
      "x-user-id": userId,
      authorization: `Bearer ${token}`,
    },
  };
}
