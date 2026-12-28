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

describe("observabilidad", () => {
  it("devuelve un identificador de solicitud y lo propaga", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["x-request-id"]).toBeTruthy();

    const conId = await app.inject({
      method: "GET",
      url: "/health",
      headers: { "x-request-id": "prueba-123" },
    });
    expect(conId.headers["x-request-id"]).toBe("prueba-123");
  });

  it("expone métricas en formato Prometheus", async () => {
    await app.inject({ method: "GET", url: "/health" });
    const response = await app.inject({ method: "GET", url: "/metrics" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/plain");
    expect(response.body).toContain("aurea_solicitudes_total");
    expect(response.body).toContain("aurea_errores_total");
  });

  it("informa las dependencias y su estado", async () => {
    const response = await app.inject({ method: "GET", url: "/health/deps" });
    expect([200, 503]).toContain(response.statusCode);
    const body = response.json();
    expect(body.dependencias.api).toBe("ok");
    expect(["ok", "falla"]).toContain(body.dependencias.base);
  });

  it("manda las cabeceras de seguridad mínimas (HU-152)", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["content-security-policy"]).toBe("default-src 'none'");
    expect(response.headers["strict-transport-security"]).toContain("max-age=");
  });

  it("las métricas no incluyen datos sensibles", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: {
        "x-tenant-id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        authorization: "Bearer secreto",
      },
      payload: { email: "nadie@demo.test", password: "clave-que-no-existe" },
    });
    const response = await app.inject({ method: "GET", url: "/metrics" });
    expect(response.body).not.toContain("secreto");
    expect(response.body).not.toContain("clave-que-no-existe");
    expect(response.body).not.toContain("authorization");
  });
});
