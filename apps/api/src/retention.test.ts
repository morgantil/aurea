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

const ORIGINAL_ENCRYPTION_KEY = process.env.RECORDS_ENCRYPTION_KEY;

beforeAll(async () => {
  // antes que nada: la ficha de más abajo necesita la clave para cifrar su contenido (HU-096).
  process.env.RECORDS_ENCRYPTION_KEY = Buffer.alloc(32, 6).toString("base64");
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

  // una ficha con contenido clínico real, para poder comprobar que el export la devuelve
  // descifrada (HU-096, RT-14) — sin esto, `records` siempre llega vacío y no prueba nada.
  const plantilla = await app.inject({
    method: "POST",
    url: "/v1/records/templates",
    headers,
    payload: {
      code: "evolucion-retencion",
      name: "Evolución",
      fields: [{ key: "motivo", label: "Motivo", type: "text", required: true }],
    },
  });
  await app.inject({
    method: "POST",
    url: "/v1/records",
    headers,
    payload: {
      patientId,
      branchId: "aaaaaaaa-0000-4000-8000-00000000000a",
      templateId: plantilla.json().templateId,
      professionalId: "4e7e0000-3333-4333-8333-4e7e00004e7e",
      content: { motivo: "control de retención" },
    },
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
  process.env.RECORDS_ENCRYPTION_KEY = ORIGINAL_ENCRYPTION_KEY;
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
    expect(response.json().records.length).toBeGreaterThan(0);
    expect(response.json().records[0].content).toEqual({ motivo: "control de retención" });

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

describe("documentos y mensajes también vencen (HU-047)", () => {
  const tenantRet = `4e7e0000-3333-4333-8333-${Date.now().toString().slice(-12)}`;
  let headersRet: Record<string, string>;
  let pacienteBloqueado = "";
  let pacienteVencido = "";
  let pacienteReciente = "";
  let documentoVencidoId = "";
  let documentoRecienteId = "";
  let documentoBloqueadoId = "";
  let mensajeVencidoId = "";
  let mensajeRecienteId = "";

  const haceDosMeses = () => {
    const fecha = new Date();
    fecha.setMonth(fecha.getMonth() - 2);
    return fecha.toISOString();
  };

  const CONTENIDO = Buffer.from("contenido de prueba").toString("base64");

  beforeAll(async () => {
    headersRet = (await crearSesionDePrueba(app, tenantRet)).headers;

    for (const [entity, action, legalBasis] of [
      ["documents", "purge", "prueba HU-047"],
      ["messages", "purge", "prueba HU-047"],
    ] as const) {
      const politica = await app.inject({
        method: "PUT",
        url: "/v1/retention/policies",
        headers: headersRet,
        payload: { entity, retentionMonths: 1, action, legalBasis },
      });
      expect(politica.statusCode, JSON.stringify(politica.json())).toBe(200);
    }

    const altaPaciente = async (fullName: string) => {
      const paciente = await app.inject({
        method: "POST",
        url: "/v1/crm/patients",
        headers: headersRet,
        payload: { fullName, document: `D${Date.now()}${Math.random().toString(36).slice(2, 6)}` },
      });
      return paciente.json().patientId as string;
    };
    pacienteBloqueado = await altaPaciente("Bloqueado Prueba");
    pacienteVencido = await altaPaciente("Vencido Documentos Prueba");
    pacienteReciente = await altaPaciente("Reciente Documentos Prueba");

    await app.inject({
      method: "POST",
      url: `/v1/retention/patients/${pacienteBloqueado}/holds`,
      headers: headersRet,
      payload: { reason: "reclamo judicial en curso, no tocar nada" },
    });

    const subirDocumento = async (patientId: string) => {
      const subida = await app.inject({
        method: "POST",
        url: "/v1/documents",
        headers: headersRet,
        payload: {
          ownerType: "patient",
          ownerId: patientId,
          filename: "estudio.pdf",
          contentType: "application/pdf",
          content: CONTENIDO,
        },
      });
      return subida.json().documentId as string;
    };
    documentoVencidoId = await subirDocumento(pacienteVencido);
    documentoRecienteId = await subirDocumento(pacienteReciente);
    documentoBloqueadoId = await subirDocumento(pacienteBloqueado);

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantRet as never }, async (tx) => {
      await tx.query("UPDATE documents.document SET created_at = $2 WHERE id = $1", [
        documentoVencidoId,
        haceDosMeses(),
      ]);
      await tx.query("UPDATE documents.document SET created_at = $2 WHERE id = $1", [
        documentoBloqueadoId,
        haceDosMeses(),
      ]);

      mensajeVencidoId = crypto.randomUUID();
      await tx.query(
        `INSERT INTO comms.message (tenant_id, id, channel, kind, patient_id, to_address, body, status, created_at)
         VALUES ($1,$2,'email','transactional',$3,'paciente@ejemplo.test','recordatorio viejo','sent',$4)`,
        [tenantRet, mensajeVencidoId, pacienteVencido, haceDosMeses()],
      );
      mensajeRecienteId = crypto.randomUUID();
      await tx.query(
        `INSERT INTO comms.message (tenant_id, id, channel, kind, patient_id, to_address, body, status)
         VALUES ($1,$2,'email','transactional',$3,'paciente@ejemplo.test','recordatorio nuevo','sent')`,
        [tenantRet, mensajeRecienteId, pacienteReciente],
      );
    });
  });

  it("el informe de vencimientos encuentra documentos y mensajes vencidos, respetando el bloqueo", async () => {
    const { expiryReport } = await import("@aurea/module-retention");
    const reporte = await expiryReport({ tenantId: tenantRet as never });

    const items = reporte.items as {
      entity: string;
      itemId?: string;
      eligible: boolean;
      reason?: string;
    }[];

    const documentoVencido = items.find(
      (item) => item.entity === "documents" && item.itemId === documentoVencidoId,
    );
    expect(documentoVencido?.eligible).toBe(true);

    const documentoReciente = items.find(
      (item) => item.entity === "documents" && item.itemId === documentoRecienteId,
    );
    expect(documentoReciente?.eligible).toBe(false);

    const documentoBloqueado = items.find(
      (item) => item.entity === "documents" && item.itemId === documentoBloqueadoId,
    );
    expect(documentoBloqueado?.eligible).toBe(false);
    expect(documentoBloqueado?.reason).toContain("bloqueo legal");

    const mensajeVencido = items.find(
      (item) => item.entity === "messages" && item.itemId === mensajeVencidoId,
    );
    expect(mensajeVencido?.eligible).toBe(true);

    const mensajeReciente = items.find(
      (item) => item.entity === "messages" && item.itemId === mensajeRecienteId,
    );
    expect(mensajeReciente?.eligible).toBe(false);
  });

  it("la ejecución programada purga el documento y el mensaje vencidos, sin tocar lo reciente ni lo bloqueado", async () => {
    const { sweepRetention } = await import("@aurea/module-retention");
    const resultado = await sweepRetention({ tenantId: tenantRet as never });

    expect(resultado.purgedDocuments).toContain(documentoVencidoId);
    expect(resultado.purgedDocuments).not.toContain(documentoRecienteId);
    expect(resultado.purgedDocuments).not.toContain(documentoBloqueadoId);
    expect(resultado.purgedMessages).toContain(mensajeVencidoId);
    expect(resultado.purgedMessages).not.toContain(mensajeRecienteId);

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantRet as never }, async (tx) => {
      const documento = await tx.query("SELECT status FROM documents.document WHERE id = $1", [
        documentoVencidoId,
      ]);
      expect(documento.rows[0].status).toBe("deleted");

      const mensaje = await tx.query("SELECT id FROM comms.message WHERE id = $1", [
        mensajeVencidoId,
      ]);
      expect(mensaje.rows).toHaveLength(0);
    });
  });

  it("correrla de nuevo no reprocesa lo ya purgado", async () => {
    const { sweepRetention } = await import("@aurea/module-retention");
    const resultado = await sweepRetention({ tenantId: tenantRet as never });
    expect(resultado.purgedDocuments).not.toContain(documentoVencidoId);
    expect(resultado.purgedMessages).not.toContain(mensajeVencidoId);
  });
});

describe("la propia bitácora también vence (AUD-07)", () => {
  const tenantAudit = `4e7e0000-4444-4444-8444-${Date.now().toString().slice(-12)}`;
  let headersAudit: Record<string, string>;

  beforeAll(async () => {
    headersAudit = (await crearSesionDePrueba(app, tenantAudit)).headers;
  });

  it("sin política para 'audit', la purga programada no hace nada", async () => {
    const { sweepAuditRetention } = await import("@aurea/module-retention");
    const resultado = await sweepAuditRetention({ tenantId: tenantAudit as never });
    expect(resultado).toEqual({ applied: false, purged: 0 });
  });

  it("con política activa, purga lo anterior al corte calculado y deja constancia", async () => {
    const politica = await app.inject({
      method: "PUT",
      url: "/v1/retention/policies",
      headers: headersAudit,
      payload: {
        entity: "audit",
        retentionMonths: 12,
        action: "purge",
        legalBasis: "prueba AUD-07",
      },
    });
    expect(politica.statusCode, JSON.stringify(politica.json())).toBe(200);

    await app.inject({
      method: "POST",
      url: "/v1/audit/events",
      headers: headersAudit,
      payload: { action: "vieja-sweep" },
    });

    const pg = (await import("pg")).default;
    const cliente = new pg.Client({
      host: process.env.POSTGRES_HOST ?? "127.0.0.1",
      port: Number(process.env.POSTGRES_PORT ?? 5432),
      database: process.env.POSTGRES_DB ?? "aurea",
      user: process.env.POSTGRES_USER ?? "aurea_migrator",
      password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
    });
    await cliente.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("SET session_replication_role = replica");
      await cliente.query(
        "UPDATE audit.log SET created_at = '2020-01-01T00:00:00.000Z' WHERE tenant_id = $1 AND action = 'vieja-sweep'",
        [tenantAudit],
      );
      await cliente.query("COMMIT");
    } finally {
      await cliente.end();
    }

    const { sweepAuditRetention } = await import("@aurea/module-retention");
    const resultado = await sweepAuditRetention({ tenantId: tenantAudit as never }, "2026-06-01");
    expect(resultado.applied).toBe(true);
    expect(resultado.purged).toBe(1);

    const { withTenantTx } = await import("@aurea/db");
    const { rows } = await withTenantTx({ tenantId: tenantAudit as never }, (tx) =>
      tx.query("SELECT action FROM audit.log ORDER BY id ASC"),
    );
    const acciones = rows.map((row: { action: string }) => row.action);
    expect(acciones).not.toContain("vieja-sweep");
    expect(acciones).toContain("audit.retention.purge");

    const bitacora = await app.inject({
      method: "GET",
      url: "/v1/retention/log",
      headers: headersAudit,
    });
    const entradas = bitacora.json().entries as { entity: string; action: string }[];
    expect(entradas.some((e) => e.entity === "audit" && e.action === "purge")).toBe(true);
  });
});
