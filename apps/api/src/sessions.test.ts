/**
 * Pruebas de aceptación de sesiones y dispositivos (IAM-05, HU-040).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";

const app = buildServer();
const tenantId = `5e55100b-1111-4111-8111-${Date.now().toString().slice(-12)}`;
const headers = { "x-tenant-id": tenantId };

const email = `sesiones-${Date.now()}@test.aurea`;
const password = "Pr#ueba-sesiones-12345";

let tokenA = "";
let tokenB = "";

beforeAll(async () => {
  await app.ready();
  await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers,
    payload: { email, fullName: "Sesiones Prueba", password },
  });

  const loginA = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers,
    payload: { email, password },
  });
  tokenA = loginA.json().token;
  const loginB = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers,
    payload: { email, password },
  });
  tokenB = loginB.json().token;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("sesiones y dispositivos (IAM-05, HU-040)", () => {
  it("lista las sesiones activas, marcando cuál es la actual", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/iam/sessions",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const sesiones = response.json().sessions as { current: boolean }[];
    expect(sesiones.length).toBeGreaterThanOrEqual(2);
    expect(sesiones.filter((s) => s.current).length).toBe(1);
  });

  it("revocar una sesión ajena a la propia la expulsa en la siguiente petición", async () => {
    const listado = await app.inject({
      method: "GET",
      url: "/v1/iam/sessions",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    const otra = (listado.json().sessions as { id: string; current: boolean }[]).find(
      (s) => !s.current,
    );
    expect(otra, JSON.stringify(listado.json())).toBeDefined();

    const revocar = await app.inject({
      method: "DELETE",
      url: `/v1/iam/sessions/${otra?.id}`,
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    expect(revocar.statusCode, JSON.stringify(revocar.json())).toBe(200);

    const conTokenB = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${tokenB}` },
    });
    expect(conTokenB.statusCode).toBe(401);
  });

  it("no se puede revocar la sesión de otro usuario", async () => {
    const otroEmail = `sesiones-otro-${Date.now()}@test.aurea`;
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
      payload: { email: otroEmail, fullName: "Otro", password: "Pr#ueba-otro-12345" },
    });
    const loginOtro = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers,
      payload: { email: otroEmail, password: "Pr#ueba-otro-12345" },
    });
    const listadoOtro = await app.inject({
      method: "GET",
      url: "/v1/iam/sessions",
      headers: { ...headers, authorization: `Bearer ${loginOtro.json().token}` },
    });
    const sesionDelOtro = (listadoOtro.json().sessions as { id: string }[])[0];
    expect(sesionDelOtro, JSON.stringify(listadoOtro.json())).toBeDefined();

    const intento = await app.inject({
      method: "DELETE",
      url: `/v1/iam/sessions/${sesionDelOtro?.id}`,
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    expect(intento.statusCode).toBe(404);
  });

  it("pagina las sesiones por cursor, sin repetir ni saltar (RT-10, HU-148)", async () => {
    const emailCursor = `sesiones-cursor-${Date.now()}@test.aurea`;
    const passwordCursor = "Pr#ueba-cursor-12345";
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
      payload: { email: emailCursor, fullName: "Cursor Prueba", password: passwordCursor },
    });
    let tokenCursor = "";
    for (let i = 0; i < 4; i++) {
      const login = await app.inject({
        method: "POST",
        url: "/v1/auth/login",
        headers,
        payload: { email: emailCursor, password: passwordCursor },
      });
      tokenCursor = login.json().token;
    }

    const primera = await app.inject({
      method: "GET",
      url: "/v1/iam/sessions?limit=2",
      headers: { ...headers, authorization: `Bearer ${tokenCursor}` },
    });
    const primeraBody = primera.json();
    expect(primeraBody.sessions).toHaveLength(2);
    expect(typeof primeraBody.nextCursor).toBe("string");

    const segunda = await app.inject({
      method: "GET",
      url: `/v1/iam/sessions?limit=2&cursor=${primeraBody.nextCursor}`,
      headers: { ...headers, authorization: `Bearer ${tokenCursor}` },
    });
    const segundaBody = segunda.json();
    expect(segundaBody.sessions).toHaveLength(2);
    const idsPrimera = primeraBody.sessions.map((s: { id: string }) => s.id);
    const idsSegunda = segundaBody.sessions.map((s: { id: string }) => s.id);
    expect(idsPrimera.some((id: string) => idsSegunda.includes(id))).toBe(false);
  });

  it("revocar todas nunca revoca la que hizo el pedido", async () => {
    const tercerLogin = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers,
      payload: { email, password },
    });
    const tokenC = tercerLogin.json().token;

    const revocarTodas = await app.inject({
      method: "POST",
      url: "/v1/iam/sessions/revoke-all",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    expect(revocarTodas.statusCode, JSON.stringify(revocarTodas.json())).toBe(200);
    expect(revocarTodas.json().revoked).toBeGreaterThanOrEqual(1);

    const propia = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${tokenA}` },
    });
    expect(propia.statusCode).toBe(200);

    const otraRevocada = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${tokenC}` },
    });
    expect(otraRevocada.statusCode).toBe(401);
  });
});
