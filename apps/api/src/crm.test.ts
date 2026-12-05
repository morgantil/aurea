/**
 * Pruebas de aceptación del módulo de clientes, contra la base local.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c0c0c0c0-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

let patientId = "";
let tagId = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("clientes", () => {
  it("rechaza un alta sin apellido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Ana" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea un cliente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Ana Gómez",
        document: "30.111.222",
        phone: "+54 9 11 4000-1001",
        email: "Ana.Gomez@Ejemplo.test",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    patientId = response.json().patientId;
    expect(response.json().duplicates).toEqual([]);
  });

  it("advierte duplicado por teléfono sin bloquear", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Ana Maria Gomez", phone: "1140001001" },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().duplicates[0]).toMatchObject({ motivo: "telefono", confianza: "alta" });
  });

  it("rechaza el mismo documento: es conflicto, no advertencia", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Otra Persona", document: "30111222" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("el alta queda auditada: quién, cuándo y con qué datos iniciales", async () => {
    const historial = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/patient/${patientId}`,
      headers,
    });
    expect(historial.statusCode, JSON.stringify(historial.json())).toBe(200);
    const alta = historial
      .json()
      .history.find((fila: { action: string }) => fila.action === "crm.patient.created");
    expect(alta).toBeDefined();
    expect(alta.detail).toMatchObject({ fullName: "Ana Gómez", document: "30.111.222" });
    expect(alta.actor_user_id).toBeTruthy();
    expect(alta.created_at).toBeTruthy();
  });

  it("busca por nombre, documento y teléfono", async () => {
    for (const q of ["Ana", "30111222", "1140001001"]) {
      const response = await app.inject({
        method: "GET",
        url: `/v1/crm/patients?q=${encodeURIComponent(q)}`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().patients.length).toBeGreaterThan(0);
    }
  });

  it("devuelve la ficha con etiquetas y consentimientos", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().full_name).toBe("Ana Gómez");
    expect(Array.isArray(response.json().tags)).toBe(true);
    expect(Array.isArray(response.json().consents)).toBe(true);
  });

  it("sin consentimiento no se puede contactar para marketing", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=marketing`,
      headers,
    });
    expect(response.json().allowed).toBe(false);
  });

  it("con consentimiento sí, y la transaccional siempre", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/consents`,
      headers,
      payload: { kind: "marketing", granted: true, source: "mostrador" },
    });
    const marketing = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=marketing`,
      headers,
    });
    expect(marketing.json().allowed).toBe(true);

    const transaccional = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=transactional`,
      headers,
    });
    expect(transaccional.json().allowed).toBe(true);
  });

  it("quien pide no ser contactado no recibe nada", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/status`,
      headers,
      payload: { status: "do_not_contact", reason: "lo pidió por teléfono" },
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=transactional`,
      headers,
    });
    expect(response.json().allowed).toBe(false);
    expect(response.json().reason).toContain("no ser contactado");
  });

  it("etiqueta un cliente", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/crm/tags",
      headers,
      payload: { name: "VIP", color: "#7c3aed" },
    });
    expect(creada.statusCode).toBe(201);
    tagId = creada.json().tagId;

    const asignada = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/tags`,
      headers,
      payload: { tagId },
    });
    expect(asignada.statusCode).toBe(200);

    const ficha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}`,
      headers,
    });
    expect(ficha.json().tags.map((t: { name: string }) => t.name)).toContain("VIP");
  });
});
