/**
 * Pruebas de aceptación del catálogo: precio versionado por sucursal.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `ca7a1060-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";

let serviceId = "";
let adminUserId = "";

beforeAll(async () => {
  await app.ready();
  const sesion = await crearSesionDePrueba(app, tenantId);
  headers = sesion.headers;
  adminUserId = sesion.userId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("catálogo", () => {
  it("crea un servicio con precio del negocio", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: "limpieza-facial",
        name: "Limpieza facial",
        durationMinutes: 60,
        price: "450.00",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    serviceId = response.json().serviceId;
  });

  it("lista el servicio con su precio vigente", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const servicio = response.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(servicio.price).toMatchObject({
      amountMinor: "45000",
      currency: "ARS",
      source: "tenant",
    });
  });

  it("un precio de sucursal gana sobre el del negocio", async () => {
    const cambio = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "550.00", branchId: SUCURSAL },
    });
    expect(cambio.statusCode, JSON.stringify(cambio.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    const servicio = response.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(servicio.price).toMatchObject({ amountMinor: "55000", source: "branch" });

    const otraSucursal = await app.inject({
      method: "GET",
      url: "/v1/catalog/services?branchId=bbbbbbbb-0000-4000-8000-00000000000b",
      headers,
    });
    const enOtra = otraSucursal.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(enOtra.price).toMatchObject({ amountMinor: "45000", source: "tenant" });
  });

  it("el precio futuro no rige hoy y sí rige mañana", async () => {
    const hoy = new Date().toISOString().slice(0, 10);
    const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    // precio nuevo con vigencia desde mañana
    const nuevo = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "600.00", branchId: SUCURSAL, validFrom: manana },
    });
    expect(nuevo.statusCode, JSON.stringify(nuevo.json())).toBe(201);
    expect(nuevo.json().closedPrevious).toBe(1);

    // hoy sigue valiendo el precio de hoy
    const deHoy = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}&onDate=${hoy}`,
      headers,
    });
    expect(
      deHoy.json().services.find((s: { id: string }) => s.id === serviceId).price,
    ).toMatchObject({
      amountMinor: "55000",
      source: "branch",
    });

    // mañana vale el nuevo
    const deManana = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}&onDate=${manana}`,
      headers,
    });
    expect(
      deManana.json().services.find((s: { id: string }) => s.id === serviceId).price,
    ).toMatchObject({ amountMinor: "60000", source: "branch" });
  });

  it("rechaza un servicio con duración inválida", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: "malo", name: "Malo", durationMinutes: 0 },
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea un paquete con sus ítems y rechaza uno vacío", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code: "pack-1",
        name: "Pack",
        price: "1200.00",
        items: [{ serviceId, quantity: 3 }],
      },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);

    const vacio = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: { code: "pack-2", name: "Vacío", price: "0.00", items: [] },
    });
    expect(vacio.statusCode).toBe(400);
  });

  it("un cambio de precio queda auditado con el anterior y el nuevo (AUD-03, HU-084)", async () => {
    const cambio = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "999.00", branchId: SUCURSAL, validFrom: "2099-01-01" },
    });
    expect(cambio.statusCode, JSON.stringify(cambio.json())).toBe(201);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/catalog.service/${serviceId}`,
      headers,
    });
    expect(historia.statusCode, JSON.stringify(historia.json())).toBe(200);
    const entrada = historia
      .json()
      .history.find(
        (fila: { action: string; detail: { after?: { amountMinor?: string } } }) =>
          fila.action === "catalog.price.changed" && fila.detail?.after?.amountMinor === "99900",
      );
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
    expect(entrada.actor_user_id).toBe(adminUserId);
    expect(entrada.detail.before).toBeTruthy();
  });
});
