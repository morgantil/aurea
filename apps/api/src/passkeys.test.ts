/**
 * Pruebas de aceptación de passkeys (IAM-04, HU-039): registro, login sin contraseña, revocación.
 *
 * El autenticador es simulado (`webauthn-test-helpers.ts`): no hay navegador, pero la ceremonia
 * (par de claves, firma, CBOR) es real y pasa por la verificación real de la librería.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";
import {
  construirRespuestaDeLogin,
  construirRespuestaDeRegistro,
  crearAutenticadorFalso,
} from "./webauthn-test-helpers.ts";

const RP_ID = "localhost";
const ORIGIN = "http://localhost:3000";

const app = buildServer();
const tenantId = `9a55ce4b-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let sesion: { headers: Record<string, string>; token: string };
let email: string;

beforeAll(async () => {
  await app.ready();
  const creada = await crearSesionDePrueba(app, tenantId);
  sesion = creada;
  // crearSesionDePrueba genera el email internamente; lo recuperamos vía el token de sesión
  const { withTenantTx } = await import("@aurea/db");
  const fila = await withTenantTx({ tenantId: tenantId as never }, (tx) =>
    tx.query("SELECT email FROM iam.app_user WHERE id = $1", [creada.userId]),
  );
  email = fila.rows[0].email;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("passkeys (IAM-04, HU-039)", () => {
  const autenticador = crearAutenticadorFalso();
  let passkeyId = "";

  it("registra un passkey para el usuario autenticado", async () => {
    const opciones = await app.inject({
      method: "POST",
      url: "/v1/iam/passkeys/register/options",
      headers: sesion.headers,
    });
    expect(opciones.statusCode, JSON.stringify(opciones.json())).toBe(200);
    const { challengeId, options } = opciones.json();
    expect(options.rp.id).toBe(RP_ID);

    const respuesta = construirRespuestaDeRegistro({
      rpId: RP_ID,
      origin: ORIGIN,
      challenge: options.challenge,
      autenticador,
    });

    const verificacion = await app.inject({
      method: "POST",
      url: "/v1/iam/passkeys/register/verify",
      headers: sesion.headers,
      payload: { challengeId, response: respuesta, deviceName: "Llave de prueba" },
    });
    expect(verificacion.statusCode, JSON.stringify(verificacion.json())).toBe(201);
    passkeyId = verificacion.json().id;
  });

  it("lo lista", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/iam/passkeys",
      headers: sesion.headers,
    });
    expect(response.statusCode).toBe(200);
    expect(
      response.json().passkeys.some((p: { id: string; device_name: string }) => p.id === passkeyId),
    ).toBe(true);
    expect(
      response.json().passkeys.find((p: { id: string }) => p.id === passkeyId).device_name,
    ).toBe("Llave de prueba");
  });

  it("ingresa sin contraseña con el passkey registrado", async () => {
    const opciones = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/options",
      headers: { "x-tenant-id": tenantId },
      payload: { email },
    });
    expect(opciones.statusCode, JSON.stringify(opciones.json())).toBe(200);
    const { challengeId, options } = opciones.json();

    const respuesta = construirRespuestaDeLogin({
      rpId: RP_ID,
      origin: ORIGIN,
      challenge: options.challenge,
      autenticador,
      counter: 1,
    });

    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/verify",
      headers: { "x-tenant-id": tenantId },
      payload: { challengeId, response: respuesta },
    });
    expect(login.statusCode, JSON.stringify(login.json())).toBe(200);
    expect(login.json().token.length).toBeGreaterThan(10);

    // el token nuevo funciona como cualquier otro: entra a una ruta protegida
    const propio = await app.inject({
      method: "GET",
      url: "/v1/iam/passkeys",
      headers: { "x-tenant-id": tenantId, authorization: `Bearer ${login.json().token}` },
    });
    expect(propio.statusCode).toBe(200);
  });

  it("un correo sin passkeys da el mismo error que uno inexistente: no se enumera", async () => {
    const sinRegistrar = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/options",
      headers: { "x-tenant-id": tenantId },
      payload: { email: "nadie@test.aurea" },
    });
    expect(sinRegistrar.statusCode).toBe(401);
    const mensajeSinRegistrar = sinRegistrar.json().detail;

    // un email que sí existe pero nunca registró un passkey
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO iam.app_user (tenant_id, id, email, full_name, status)
         VALUES ($1, gen_random_uuid(), $2, 'Sin Passkey', 'active')`,
        [tenantId, "sin-passkey@test.aurea"],
      );
    });
    const existeSinPasskey = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/options",
      headers: { "x-tenant-id": tenantId },
      payload: { email: "sin-passkey@test.aurea" },
    });
    expect(existeSinPasskey.statusCode).toBe(401);
    expect(existeSinPasskey.json().detail).toBe(mensajeSinRegistrar);
  });

  it("el desafío no se puede reutilizar", async () => {
    const opciones = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/options",
      headers: { "x-tenant-id": tenantId },
      payload: { email },
    });
    const { challengeId, options } = opciones.json();
    const respuesta = construirRespuestaDeLogin({
      rpId: RP_ID,
      origin: ORIGIN,
      challenge: options.challenge,
      autenticador,
      counter: 2,
    });

    const primera = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/verify",
      headers: { "x-tenant-id": tenantId },
      payload: { challengeId, response: respuesta },
    });
    expect(primera.statusCode, JSON.stringify(primera.json())).toBe(200);

    const segunda = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/verify",
      headers: { "x-tenant-id": tenantId },
      payload: { challengeId, response: respuesta },
    });
    expect(segunda.statusCode).toBe(401);
  });

  it("revocarlo impide volver a usarlo para entrar", async () => {
    const revocar = await app.inject({
      method: "DELETE",
      url: `/v1/iam/passkeys/${passkeyId}`,
      headers: sesion.headers,
    });
    expect(revocar.statusCode, JSON.stringify(revocar.json())).toBe(200);

    const opciones = await app.inject({
      method: "POST",
      url: "/v1/auth/passkey/options",
      headers: { "x-tenant-id": tenantId },
      payload: { email },
    });
    // sin passkeys activos, es el mismo rechazo que "no hay ninguno registrado"
    expect(opciones.statusCode).toBe(401);

    const lista = await app.inject({
      method: "GET",
      url: "/v1/iam/passkeys",
      headers: sesion.headers,
    });
    expect(lista.json().passkeys).toEqual([]);
  });
});
