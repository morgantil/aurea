/**
 * Pruebas de aceptación del copiloto: responde con datos, no inventa y no modifica nada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c0901700-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  // datos mínimos: dos pacientes y una venta
  for (const nombre of ["Copiloto Uno", "Copiloto Dos"]) {
    await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: nombre,
        document: `C${Date.now().toString().slice(-8)}${nombre.slice(-3)}`,
      },
    });
  }
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("copiloto", () => {
  it("responde la agenda del día con un dato real", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cómo está la agenda de hoy?" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().intent).toBe("agenda_hoy");
    expect(response.json().answer).toContain("turnos");
    expect(response.json().facts).toHaveProperty("turnos");
  });

  it("cuenta los pacientes inactivos", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuántos pacientes están inactivos hace meses?" },
    });
    expect(response.json().intent).toBe("pacientes_inactivos");
    expect(Number(response.json().facts.inactivos)).toBeGreaterThanOrEqual(2);
  });

  it("informa los ingresos del mes", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuánto facturamos este mes?" },
    });
    expect(response.json().intent).toBe("ingresos_periodo");
    expect(response.json().answer).toMatch(/factur/i);
  });

  it("cuando no entiende, lo dice y sugiere", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Qué opinás del color de la pared?" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().intent).toBeNull();
    expect(response.json().answer).toContain("No puedo responder");
    expect(response.json().suggestions.length).toBeGreaterThan(0);
  });

  it("se niega a modificar datos", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "borra la ficha del paciente" },
    });
    expect(response.statusCode).toBe(412);
    expect(response.json().detail).toContain("solo consulta");
  });

  it("guarda la conversación y su trazabilidad", async () => {
    const primera = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cómo está la agenda de hoy?" },
    });
    const conversationId = primera.json().conversationId;

    const segunda = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuánto facturamos este mes?", conversationId },
    });
    expect(segunda.json().conversationId).toBe(conversationId);

    const historial = await app.inject({
      method: "GET",
      url: `/v1/copilot/conversations/${conversationId}`,
      headers,
    });
    expect(historial.statusCode).toBe(200);
    expect(historial.json().messages.length).toBe(4);
  });

  it("rechaza preguntas demasiado cortas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "hola" },
    });
    expect(response.statusCode).toBe(400);
  });
});
