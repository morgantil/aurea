/**
 * Pruebas de aceptación de retención: bloqueo legal, anonimización y exportación.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `4e7e0000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

let patientId = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Retención Prueba",
      document: `R${Date.now().toString().slice(-8)}`,
      email: "retencion@ejemplo.test",
      phone: "1140008888",
    },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("retención", () => {
  it("una política sin fundamento legal se rechaza", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/v1/retention/policies",
      headers,
      payload: { entity: "patients", retentionMonths: 120, action: "anonymize", legalBasis: "" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("no anonimiza a alguien dentro del plazo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${patientId}/anonymize`,
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(412);
    expect(response.json().detail).toContain("plazo");
  });

  it("con un bloqueo legal vigente tampoco", async () => {
    const bloqueo = await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${patientId}/holds`,
      headers,
      payload: { reason: "reclamo judicial por mala praxis", reference: "EXP-123" },
    });
    expect(bloqueo.statusCode, JSON.stringify(bloqueo.json())).toBe(201);

    // aunque se fuerza la fecha, el bloqueo gana
    const intento = await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${patientId}/anonymize`,
      headers,
      payload: { asOf: "2099-01-01" },
    });
    expect(intento.statusCode).toBe(412);
    expect(intento.json().detail).toContain("bloqueo legal");

    const holds = await app.inject({
      method: "GET",
      url: `/v1/retention/patients/${patientId}/holds`,
      headers,
    });
    expect(holds.json().holds.length).toBe(1);
  });

  it("un bloqueo sin motivo concreto se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${patientId}/holds`,
      headers,
      payload: { reason: "x" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("liberar el bloqueo permite continuar", async () => {
    const holds = await app.inject({
      method: "GET",
      url: `/v1/retention/patients/${patientId}/holds`,
      headers,
    });
    const holdId = holds.json().holds[0].id;

    const liberado = await app.inject({
      method: "POST",
      url: `/v1/retention/holds/${holdId}/release`,
      headers,
    });
    expect(liberado.statusCode).toBe(200);

    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/retention/holds/${holdId}/release`,
      headers,
    });
    expect(otraVez.statusCode).toBe(409);
  });

  it("cumplido el plazo, anonimiza y conserva el historial", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${patientId}/anonymize`,
      headers,
      payload: { asOf: "2099-01-01" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);

    const ficha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}`,
      headers,
    });
    expect(ficha.json().full_name).toContain("anonimizado");
    expect(ficha.json().email).toBeNull();
    expect(ficha.json().phone).toBeNull();
  });

  it("la exportación entrega todo lo de la persona y queda registrada", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/retention/patients/${patientId}/export`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().patient).toBeDefined();
    expect(Array.isArray(response.json().appointments)).toBe(true);
    expect(Array.isArray(response.json().records)).toBe(true);

    const bitacora = await app.inject({ method: "GET", url: "/v1/retention/log", headers });
    const acciones = (bitacora.json().entries as { action: string }[]).map((e) => e.action);
    expect(acciones).toContain("export");
    expect(acciones).toContain("hold");
    expect(acciones).toContain("anonymize");
  });
});

describe("ejecución programada (RET, HU-038)", () => {
  const tenantSweep = `4e7e0000-2222-4222-8222-${Date.now().toString().slice(-12)}`;
  let headersSweep: Record<string, string>;
  let vencidoId = "";
  let recienteId = "";

  beforeAll(async () => {
    headersSweep = (await crearSesionDePrueba(app, tenantSweep)).headers;

    const politica = await app.inject({
      method: "PUT",
      url: "/v1/retention/policies",
      headers: headersSweep,
      payload: {
        entity: "patients",
        retentionMonths: 1,
        action: "anonymize",
        legalBasis: "prueba de ejecución programada",
      },
    });
    expect(politica.statusCode, JSON.stringify(politica.json())).toBe(200);

    const vencido = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersSweep,
      payload: { fullName: "Vencido Prueba", document: `V${Date.now().toString().slice(-8)}` },
    });
    vencidoId = vencido.json().patientId;

    const reciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersSweep,
      payload: { fullName: "Reciente Prueba", document: `C${Date.now().toString().slice(-8)}` },
    });
    recienteId = reciente.json().patientId;

    // se fuerza la fecha de alta del "vencido" a hace 3 meses: con política de 1 mes, ya venció
    const { withTenantTx } = await import("@aurea/db");
    const haceTresMeses = new Date();
    haceTresMeses.setMonth(haceTresMeses.getMonth() - 3);
    await withTenantTx({ tenantId: tenantSweep as never }, (tx) =>
      tx.query("UPDATE crm.patient SET created_at = $2 WHERE id = $1", [
        vencidoId,
        haceTresMeses.toISOString(),
      ]),
    );
  });

  it("la ejecución programada anonimiza solo lo vencido, sin tocar lo reciente", async () => {
    const { sweepRetention } = await import("@aurea/module-retention");
    const resultado = await sweepRetention({ tenantId: tenantSweep as never });

    expect(resultado.anonymized).toContain(vencidoId);
    expect(resultado.anonymized).not.toContain(recienteId);

    const ficha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${vencidoId}`,
      headers: headersSweep,
    });
    expect(ficha.json().full_name).toContain("anonimizado");

    const otraFicha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${recienteId}`,
      headers: headersSweep,
    });
    expect(otraFicha.json().full_name).toBe("Reciente Prueba");
  });

  it("correrla de nuevo no falla ni duplica: ya no hay nada elegible para el vencido", async () => {
    const { sweepRetention } = await import("@aurea/module-retention");
    const resultado = await sweepRetention({ tenantId: tenantSweep as never });
    expect(resultado.anonymized).not.toContain(vencidoId);
  });
});
