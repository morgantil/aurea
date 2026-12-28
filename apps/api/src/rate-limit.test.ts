import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";

const app = buildServer();

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("límite de solicitudes en autenticación (HU-154)", () => {
  it("corta con 429 después de superar el límite por IP, incluso sin credenciales válidas", async () => {
    const tenantId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const payload = { email: "nadie@demo.test", password: "lo-que-sea" };
    const headers = { "x-tenant-id": tenantId };

    const respuestas = [];
    for (let i = 0; i < 12; i++) {
      respuestas.push(
        await app.inject({ method: "POST", url: "/v1/auth/login", headers, payload }),
      );
    }

    // las primeras, dentro del límite, nunca son 429 (son 401: credenciales inválidas, que es la
    // respuesta de negocio normal, no la del límite)
    for (const respuesta of respuestas.slice(0, 10)) {
      expect(respuesta.statusCode).not.toBe(429);
    }

    // a partir de la undécima, el límite corta antes de que la ruta llegue a validar nada
    const cortadas = respuestas.slice(10);
    for (const respuesta of cortadas) {
      expect(respuesta.statusCode).toBe(429);
      expect(respuesta.headers["retry-after"]).toBeTruthy();
    }
  });

  it("el límite es por ruta: otra ruta de autenticación no se ve afectada por el consumo de login", async () => {
    const tenantId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeef";
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/request",
      headers: { "x-tenant-id": tenantId },
      payload: { email: "nadie@demo.test" },
    });
    expect(respuesta.statusCode).not.toBe(429);
  });
});
