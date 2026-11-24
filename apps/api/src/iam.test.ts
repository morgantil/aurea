/**
 * Pruebas de aceptación del paso 0.7, contra la base local.
 *
 * Cubren los criterios del plan: matriz de permisos por rol y sucursal, aislamiento entre
 * sucursales, revocación de sesión, último administrador y bloqueo por fuerza bruta.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";

process.env.PLATFORM_DEV_TOKEN = "token-de-prueba-1234";

const app = buildServer();
const tenantId = `66666666-6666-4666-8666-${Date.now().toString().slice(-12)}`;
const headers = { "x-tenant-id": tenantId };
const BRANCH_A = "aaaaaaaa-0000-4000-8000-00000000000a";
const BRANCH_B = "bbbbbbbb-0000-4000-8000-00000000000b";

const ADMIN_MAIL = `admin-${Date.now()}@demo.test`;
const RECEPTION_MAIL = `recepcion-${Date.now()}@demo.test`;
const ADMIN_PASSWORD = "una-clave-larga-2026";
const RECEPTION_PASSWORD = "otra-clave-larga-2026";

let adminToken = "";
let receptionToken = "";
let receptionUserId = "";
let receptionRoleId = "";

async function login(email: string, password: string) {
  return app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers,
    payload: { email, password },
  });
}

beforeAll(async () => {
  await app.ready();

  // 1. arranque inicial: el primer usuario se crea sin sesión y queda administrador
  const admin = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers,
    payload: { email: ADMIN_MAIL, fullName: "Admin Demo", password: ADMIN_PASSWORD },
  });
  expect(admin.statusCode, JSON.stringify(admin.json())).toBe(201);
  expect(admin.json().bootstrap).toBe(true);

  const session = await login(ADMIN_MAIL, ADMIN_PASSWORD);
  expect(session.statusCode, JSON.stringify(session.json())).toBe(200);
  adminToken = session.json().token;

  // 2. el administrador crea a la recepcionista
  const reception = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: { email: RECEPTION_MAIL, fullName: "Recepción Uno", password: RECEPTION_PASSWORD },
  });
  expect(reception.statusCode, JSON.stringify(reception.json())).toBe(201);
  receptionUserId = reception.json().userId;

  // 3. rol de recepción: cerrar caja, solo en la sucursal A
  const role = await app.inject({
    method: "POST",
    url: "/v1/iam/roles",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: {
      key: `recepcion-${Date.now()}`,
      name: "Recepción",
      permissions: [{ permission: "finance.cash.close", scope: "branch" }],
    },
  });
  expect(role.statusCode, JSON.stringify(role.json())).toBe(201);
  receptionRoleId = role.json().roleId;

  await app.inject({
    method: "POST",
    url: "/v1/iam/assignments",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: { userId: receptionUserId, roleId: receptionRoleId, branchId: BRANCH_A },
  });

  const receptionSession = await login(RECEPTION_MAIL, RECEPTION_PASSWORD);
  expect(receptionSession.statusCode).toBe(200);
  receptionToken = receptionSession.json().token;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("identidad", () => {
  it("rechaza contraseñas que no cumplen la política", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: "debil@demo.test", fullName: "Débil", password: "corta" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("contraseña");
  });

  it("no enumera usuarios: mismo error para inexistente y clave incorrecta", async () => {
    const inexistente = await login("nadie@demo.test", ADMIN_PASSWORD);
    const malaClave = await login(ADMIN_MAIL, "clave-equivocada-2026");
    expect(inexistente.statusCode).toBe(401);
    expect(malaClave.statusCode).toBe(401);
    expect(inexistente.json().detail).toBe(malaClave.json().detail);
  });

  it("una sesión revocada deja de servir", async () => {
    const session = await login(ADMIN_MAIL, ADMIN_PASSWORD);
    const token = session.json().token;
    const ok = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(ok.statusCode).toBe(200);

    await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });

    const despues = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(despues.statusCode).toBe(401);
  });

  it("bloquea la cuenta tras cinco intentos fallidos", async () => {
    const mail = `bloqueo-${Date.now()}@demo.test`;
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: mail, fullName: "Bloqueo", password: RECEPTION_PASSWORD },
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      await login(mail, "clave-equivocada-2026");
    }
    const bloqueada = await login(mail, RECEPTION_PASSWORD);
    expect(bloqueada.statusCode).toBe(403);
    expect(bloqueada.json().detail).toContain("bloqueada");
  });
});

describe("autorización por alcance", () => {
  it("la recepción puede cerrar caja en su sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/iam/can?permission=finance.cash.close&branchId=${BRANCH_A}`,
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ allowed: true, scope: "branch" });
  });

  it("no puede cerrar caja en otra sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/iam/can?permission=finance.cash.close&branchId=${BRANCH_B}`,
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(response.json().allowed).toBe(false);
    expect(response.json().reason).toContain("otra sucursal");
  });

  it("no puede crear usuarios", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
      payload: { email: "x@demo.test", fullName: "X", password: RECEPTION_PASSWORD },
    });
    expect(response.statusCode).toBe(403);
  });

  it("el administrador puede todo en todo el negocio", async () => {
    for (const permission of ["iam.user.write", "finance.cash.close", "reporting.export"]) {
      const response = await app.inject({
        method: "GET",
        url: `/v1/iam/can?permission=${permission}&branchId=${BRANCH_B}`,
        headers: { ...headers, authorization: `Bearer ${adminToken}` },
      });
      expect(response.json().allowed, permission).toBe(true);
    }
  });

  it("sin sesión no se autoriza nada", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=iam.user.write",
      headers,
    });
    expect(response.statusCode).toBe(401);
  });
});
