/**
 * Pruebas de aceptación de suscripciones: alta, uso con límites, cambio prorrateado y factura.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `b1111000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

let planCode = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  // se usa un plan del catálogo; si no hay ninguno, se crea uno para la prueba
  const { withPlatformTx } = await import("@aurea/db");
  planCode = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT code FROM platform.plan ORDER BY price_minor DESC LIMIT 1",
    );
    if (rows[0]) return rows[0].code as string;
    // id no tiene valor por defecto: se genera explícitamente
    await tx.query(
      `INSERT INTO platform.plan (id, code, name, price_minor, currency)
       VALUES (gen_random_uuid(), 'prueba', 'Prueba', 3000000, 'ARS') ON CONFLICT (code) DO NOTHING`,
    );
    return "prueba";
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("suscripciones", () => {
  it("sin suscripción, el endpoint lo informa", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/billing/subscription", headers });
    expect(response.statusCode).toBe(404);
  });

  it("suscribe al negocio con un plan existente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers,
      payload: { planCode, price: "300.00", seats: 3 },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().cycle.start).toBeTruthy();
    expect(response.json().cycle.end).toBeTruthy();
  });

  it("no permite dos suscripciones vivas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers,
      payload: { planCode, price: "300.00" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("rechaza un plan inexistente", async () => {
    // tenant aparte: el principal ya tiene una suscripción activa (ver la prueba de arriba) y esa
    // validación taparía la del plan inexistente.
    const otro = `c0c0c0c0-3333-4333-8333-${Date.now().toString().slice(-12)}`;
    const sesionOtro = await crearSesionDePrueba(app, otro);
    const response = await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers: sesionOtro.headers,
      payload: { planCode: "no-existe", price: "100.00" },
    });
    expect(response.statusCode).toBe(404);
  });

  it("el uso informa cada métrica y su límite", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/billing/usage", headers });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const metricas = (response.json().usage as { metric: string }[]).map((u) => u.metric);
    expect(metricas).toContain("patients");
    expect(metricas).toContain("seats");

    const pacientes = (
      response.json().usage as { metric: string; check: { allowed: boolean } }[]
    ).find((u) => u.metric === "patients");
    expect(pacientes?.check.allowed).toBe(true);
  });

  it("el cambio de plan a mitad de ciclo prorratea", async () => {
    const hoy = new Date().toISOString().slice(0, 10);
    const response = await app.inject({
      method: "POST",
      url: "/v1/billing/change-plan",
      headers,
      payload: { planCode, price: "600.00", changeDate: hoy },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().prorated.daysInCycle).toBeGreaterThan(0);
    expect(response.json().prorated.kind).toBe("charge");
  });

  it("emite la factura del período y es inmutable", async () => {
    const factura = await app.inject({ method: "POST", url: "/v1/billing/invoices", headers });
    expect(factura.statusCode, JSON.stringify(factura.json())).toBe(201);

    const lista = await app.inject({ method: "GET", url: "/v1/billing/invoices", headers });
    expect(lista.json().invoices.length).toBeGreaterThan(0);

    const { withTenantTx } = await import("@aurea/db");
    const error = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      try {
        await tx.query("UPDATE billing.invoice SET total_minor = 1");
        return null;
      } catch (caught) {
        return caught as Error;
      }
    });
    expect(error, "una factura emitida no se edita").not.toBeNull();
  });
});
