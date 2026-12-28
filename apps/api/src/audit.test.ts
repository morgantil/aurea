/**
 * Pruebas de aceptación del paso 0.8: bitácora inmutable, historial por entidad y cuotas.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `77777777-7777-4777-8777-${Date.now().toString().slice(-12)}`;
let userId: string;
let headers: Record<string, string>;

beforeAll(async () => {
  await app.ready();
  const sesion = await crearSesionDePrueba(app, tenantId);
  userId = sesion.userId;
  headers = sesion.headers;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("auditoría", () => {
  it("registra un evento y lo devuelve en el historial de la entidad", async () => {
    const entityId = "99999999-9999-4999-8999-999999999999";
    const created = await app.inject({
      method: "POST",
      url: "/v1/audit/events",
      headers,
      payload: { action: "crm.patient.read", entityType: "patient", entityId },
    });
    expect(created.statusCode, JSON.stringify(created.json())).toBe(201);

    const history = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/patient/${entityId}`,
      headers,
    });
    expect(history.statusCode).toBe(200);
    const rows = history.json().history;
    expect(rows.some((row: { action: string }) => row.action === "crm.patient.read")).toBe(true);
    expect(rows[0].actor_user_id).toBe(userId);
  });

  it("la lectura de la bitácora también queda auditada", async () => {
    const entityId = "99999999-9999-4999-8999-999999999998";
    await app.inject({
      method: "GET",
      url: `/v1/audit/entity/patient/${entityId}`,
      headers,
    });
    const history = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/patient/${entityId}`,
      headers,
    });
    const acciones = history.json().history.map((row: { action: string }) => row.action);
    expect(acciones).toContain("audit.entity.read");
  });

  it("la actividad de un usuario se puede filtrar por rango", async () => {
    const from = new Date(Date.now() - 60_000).toISOString();
    const response = await app.inject({
      method: "GET",
      url: `/v1/audit/user/${userId}?from=${encodeURIComponent(from)}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(Array.isArray(response.json().activity)).toBe(true);
  });

  it("la bitácora no admite modificación ni borrado", async () => {
    const { withTenantTx } = await import("@aurea/db");
    // capa 1: el rol de aplicación no tiene privilegio de modificar
    await expect(
      withTenantTx({ tenantId: tenantId as never, userId: userId as never }, async (tx) => {
        await tx.query("UPDATE audit.log SET action = 'alterado' WHERE tenant_id = $1", [tenantId]);
      }),
    ).rejects.toThrow();

    await expect(
      withTenantTx({ tenantId: tenantId as never, userId: userId as never }, async (tx) => {
        await tx.query("DELETE FROM audit.log WHERE tenant_id = $1", [tenantId]);
      }),
    ).rejects.toThrow();

    // capa 2: incluso con un rol que sí puede, el disparador lo impide
    const { withPlatformTx } = await import("@aurea/db");
    await expect(
      withPlatformTx(async (tx) => {
        await tx.query("UPDATE audit.log SET action = 'alterado' WHERE tenant_id = $1", [tenantId]);
      }),
    ).rejects.toThrow(/solo inserción/);
  });

  it("detecta una alteración hecha directamente en la base, saltando la aplicación (AUD-06)", async () => {
    const entityId = "99999999-9999-4999-8999-999999999997";
    await app.inject({
      method: "POST",
      url: "/v1/audit/events",
      headers,
      payload: { action: "crm.patient.read", entityType: "patient", entityId },
    });

    const antes = await app.inject({ method: "GET", url: "/v1/audit/integrity", headers });
    expect(antes.statusCode, JSON.stringify(antes.json())).toBe(200);
    expect(antes.json().breaks).toEqual([]);

    // Nadie en la aplicación puede alterar una fila (la prueba de arriba ya lo demuestra, en dos
    // capas). Para probar que la verificación detecta una alteración real, hay que saltarse la
    // aplicación por completo: conectar como superusuario y apagar el disparador — exactamente
    // lo que alguien con acceso directo a la base podría hacer, y lo que AUD-06 existe para
    // detectar después, no para impedir en el momento.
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
        "UPDATE audit.log SET action = 'alterado-a-mano' WHERE tenant_id = $1 AND action = 'crm.patient.read' AND entity_id = $2",
        [tenantId, entityId],
      );
      await cliente.query("COMMIT");
    } finally {
      await cliente.end();
    }

    const despues = await app.inject({ method: "GET", url: "/v1/audit/integrity", headers });
    expect(despues.statusCode, JSON.stringify(despues.json())).toBe(200);
    expect(despues.json().breaks.some((b: { kind: string }) => b.kind === "altered")).toBe(true);
  });

  it("otro negocio no ve estas líneas", async () => {
    const otroTenant = `aaaa1111-1111-4111-8111-${Date.now().toString().slice(-12)}`;
    const sesionOtroTenant = await crearSesionDePrueba(app, otroTenant);
    const response = await app.inject({
      method: "GET",
      url: `/v1/audit/user/${userId}`,
      headers: sesionOtroTenant.headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().activity).toHaveLength(0);
  });
});

describe("búsqueda y exportación de la bitácora (AUD-02, AUD-08)", () => {
  const tenantExport = `55555555-5555-4555-8555-${Date.now().toString().slice(-12)}`;
  let headersExport: Record<string, string>;
  const entityId = "99999999-9999-4999-8999-999999999990";

  beforeAll(async () => {
    headersExport = (await crearSesionDePrueba(app, tenantExport)).headers;
    for (const action of ["evento-a", "evento-b", "evento-c"]) {
      await app.inject({
        method: "POST",
        url: "/v1/audit/events",
        headers: headersExport,
        payload: { action, entityType: "patient", entityId },
      });
    }
    await app.inject({
      method: "POST",
      url: "/v1/audit/events",
      headers: headersExport,
      payload: { action: "otra-entidad" },
    });
  });

  it("filtra por entidad y pagina por cursor (RT-10, HU-148)", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/audit/log?entityType=patient&entityId=${entityId}&limit=2`,
      headers: headersExport,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const body = response.json();
    expect(body.rows).toHaveLength(2);
    expect(typeof body.nextCursor).toBe("string");
    expect(body.rows.every((row: { entity_id: string }) => row.entity_id === entityId)).toBe(true);

    const siguiente = await app.inject({
      method: "GET",
      url: `/v1/audit/log?entityType=patient&entityId=${entityId}&limit=2&cursor=${body.nextCursor}`,
      headers: headersExport,
    });
    const siguienteBody = siguiente.json();
    expect(siguienteBody.rows).toHaveLength(1);
    expect(siguienteBody.nextCursor).toBeNull();
    const idsPrimera = body.rows.map((row: { id: string }) => row.id);
    const idsSegunda = siguienteBody.rows.map((row: { id: string }) => row.id);
    expect(idsPrimera.some((id: string) => idsSegunda.includes(id))).toBe(false);
  });

  it("la exportación trae exactamente lo mismo que la consulta en pantalla para el mismo filtro", async () => {
    const pantalla = await app.inject({
      method: "GET",
      url: `/v1/audit/log?entityType=patient&entityId=${entityId}&limit=500`,
      headers: headersExport,
    });
    const exportado = await app.inject({
      method: "GET",
      url: `/v1/audit/export?entityType=patient&entityId=${entityId}`,
      headers: headersExport,
    });
    expect(exportado.statusCode).toBe(200);
    expect(exportado.headers["content-type"]).toContain("text/csv");

    const filas = pantalla.json().rows as { id: string; action: string }[];
    const csv = exportado.body as string;
    const lineasCsv = csv.trim().split("\r\n");
    expect(lineasCsv).toHaveLength(filas.length + 1); // encabezado + filas
    for (const fila of filas) {
      expect(csv).toContain(fila.action);
    }
  });

  it("la propia exportación queda registrada en la bitácora", async () => {
    const bitacora = await app.inject({
      method: "GET",
      url: "/v1/audit/log?action=audit.export",
      headers: headersExport,
    });
    expect(bitacora.json().rows.length).toBeGreaterThan(0);
  });
});

describe("retención de la bitácora (AUD-07)", () => {
  const tenantPurga = `66666666-6666-4666-8666-${Date.now().toString().slice(-12)}`;
  let headersPurga: Record<string, string>;

  beforeAll(async () => {
    headersPurga = (await crearSesionDePrueba(app, tenantPurga)).headers;
  });

  it("purga lo anterior al corte, deja constancia encadenada y no rompe la cadena", async () => {
    const hace3Anios = "1999-12-25T00:00:00.000Z";
    for (const action of ["vieja-uno", "vieja-dos", "reciente"]) {
      const creado = await app.inject({
        method: "POST",
        url: "/v1/audit/events",
        headers: headersPurga,
        payload: { action },
      });
      expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);
    }

    // se simula que las dos primeras son viejas: lo mismo que la prueba de alteración de arriba,
    // apagando el disparador como solo un acceso directo a la base podría hacer.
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
        "UPDATE audit.log SET created_at = $2 WHERE tenant_id = $1 AND action IN ('vieja-uno','vieja-dos')",
        [tenantPurga, hace3Anios],
      );
      await cliente.query("COMMIT");
    } finally {
      await cliente.end();
    }

    const { purgeAuditLogBefore } = await import("@aurea/module-audit");
    const corte = "2010-01-01T00:00:00.000Z";
    const resultado = await purgeAuditLogBefore({ tenantId: tenantPurga as never }, corte);
    expect(resultado.purged).toBe(2);

    const { withTenantTx } = await import("@aurea/db");
    const { rows } = await withTenantTx({ tenantId: tenantPurga as never }, (tx) =>
      tx.query("SELECT action FROM audit.log ORDER BY id ASC"),
    );
    const acciones = rows.map((row: { action: string }) => row.action);
    expect(acciones).not.toContain("vieja-uno");
    expect(acciones).not.toContain("vieja-dos");
    expect(acciones).toContain("reciente");
    expect(acciones).toContain("audit.retention.purge");

    const integridad = await app.inject({
      method: "GET",
      url: "/v1/audit/integrity",
      headers: headersPurga,
    });
    expect(integridad.json().breaks).toEqual([]);
  });

  it("si no hay nada anterior al corte, no purga ni deja constancia", async () => {
    const { purgeAuditLogBefore } = await import("@aurea/module-audit");
    const resultado = await purgeAuditLogBefore(
      { tenantId: tenantPurga as never },
      "1999-01-01T00:00:00.000Z",
    );
    expect(resultado.purged).toBe(0);

    const { withTenantTx } = await import("@aurea/db");
    const { rows } = await withTenantTx({ tenantId: tenantPurga as never }, (tx) =>
      tx.query("SELECT count(*)::int AS n FROM audit.log WHERE action = 'audit.retention.purge'"),
    );
    expect(rows[0].n).toBe(1); // sigue siendo la única constancia, de la prueba anterior
  });

  it("sin pasar por purgeAuditLogBefore, un DELETE directo sigue bloqueado", async () => {
    const { withTenantTx } = await import("@aurea/db");
    await expect(
      withTenantTx({ tenantId: tenantPurga as never }, (tx) =>
        tx.query("DELETE FROM audit.log WHERE tenant_id = $1", [tenantPurga]),
      ),
    ).rejects.toThrow(/solo inserción/);
  });
});

describe("soporte y cuotas", () => {
  it("la sesión de soporte exige motivo y consentimiento", async () => {
    const sinConsentimiento = await app.inject({
      method: "POST",
      url: "/v1/support/sessions",
      headers,
      payload: {
        operatorId: "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb",
        userId,
        reason: "revisar",
        consent: false,
      },
    });
    expect(sinConsentimiento.statusCode).toBe(412);

    const sinMotivo = await app.inject({
      method: "POST",
      url: "/v1/support/sessions",
      headers,
      payload: {
        operatorId: "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb",
        userId,
        reason: "  ",
        consent: true,
      },
    });
    expect(sinMotivo.statusCode).toBe(400);
  });

  it("abre y cierra una sesión de soporte auditada", async () => {
    const abierta = await app.inject({
      method: "POST",
      url: "/v1/support/sessions",
      headers,
      payload: {
        operatorId: "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb",
        userId,
        reason: "problema de acceso",
        consent: true,
        minutes: 15,
      },
    });
    expect(abierta.statusCode, JSON.stringify(abierta.json())).toBe(201);

    const activa = await app.inject({
      method: "GET",
      url: `/v1/support/sessions/active?operatorId=bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb&userId=${userId}`,
      headers,
    });
    expect(activa.json().active).not.toBeNull();

    await app.inject({
      method: "DELETE",
      url: `/v1/support/sessions/${abierta.json().supportSessionId}`,
      headers,
    });
    const despues = await app.inject({
      method: "GET",
      url: `/v1/support/sessions/active?operatorId=bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb&userId=${userId}`,
      headers,
    });
    expect(despues.json().active).toBeNull();
  });

  it("la cuota se agota y deja de consumir", async () => {
    await app.inject({ method: "PUT", url: "/v1/quotas/ai.calls", headers, payload: { limit: 3 } });

    const primera = await app.inject({
      method: "POST",
      url: "/v1/quotas/ai.calls/consume",
      headers,
      payload: {},
    });
    expect(primera.statusCode).toBe(200);
    expect(primera.json().status.remaining).toBe(2);

    await app.inject({ method: "POST", url: "/v1/quotas/ai.calls/consume", headers, payload: {} });
    await app.inject({ method: "POST", url: "/v1/quotas/ai.calls/consume", headers, payload: {} });

    const cuarta = await app.inject({
      method: "POST",
      url: "/v1/quotas/ai.calls/consume",
      headers,
      payload: {},
    });
    expect(cuarta.statusCode).toBe(409);
    expect(cuarta.json().status.exceeded).toBe(true);
    expect(cuarta.json().status.used).toBe(3);
  });
});
