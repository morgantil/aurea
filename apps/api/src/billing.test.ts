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

describe("el cupo del plan bloquea el alta, no solo avisa", () => {
  // `assertCanAdd` (billing) existía desde que se construyeron los límites, pero ningún módulo lo
  // llamaba antes de crear el recurso: un negocio podía superar su tope sin que nada lo frenara.
  const tenantCupo = `b1111000-2222-4222-8222-${Date.now().toString().slice(-12)}`;
  let headersCupo: Record<string, string>;

  beforeAll(async () => {
    headersCupo = (await crearSesionDePrueba(app, tenantCupo)).headers;
    const { withPlatformTx } = await import("@aurea/db");
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.plan (id, code, name, price_minor, currency)
         VALUES (gen_random_uuid(), 'cupo-chico', 'Cupo chico', 100000, 'ARS')
         ON CONFLICT (code) DO NOTHING`,
      );
      await tx.query(
        `INSERT INTO platform.plan_limit (plan_code, metric, limit_value) VALUES
           ('cupo-chico', 'patients', 1),
           ('cupo-chico', 'branches', 0),
           ('cupo-chico', 'messages_month', 0),
           ('cupo-chico', 'storage_mb', 0),
           ('cupo-chico', 'seats', 1)
         ON CONFLICT (plan_code, metric) DO UPDATE SET limit_value = excluded.limit_value`,
      );
    });
    await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers: headersCupo,
      payload: { planCode: "cupo-chico", price: "100.00", seats: 1 },
    });
  });

  it("deja crear pacientes hasta el tope y bloquea el siguiente con 412 y el motivo", async () => {
    const primero = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersCupo,
      payload: { fullName: "Paciente Uno", document: `U${Date.now().toString().slice(-8)}` },
    });
    expect(primero.statusCode, JSON.stringify(primero.json())).toBe(201);

    const segundo = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersCupo,
      payload: { fullName: "Paciente Dos", document: `D${Date.now().toString().slice(-8)}` },
    });
    expect(segundo.statusCode, JSON.stringify(segundo.json())).toBe(412);
    expect(segundo.json().detail).toContain("patients");
  });

  it("también bloquea una sucursal nueva al llegar al tope", async () => {
    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: headersCupo,
      payload: {
        legalName: "Cupo SRL",
        taxId: `${Date.now()}`,
        taxCondition: "monotributo",
      },
    });
    expect(entidad.statusCode, JSON.stringify(entidad.json())).toBe(201);

    const sucursal = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: headersCupo,
      payload: { legalEntityId: entidad.json().id, name: "Sede única", address: "Calle 1" },
    });
    expect(sucursal.statusCode, JSON.stringify(sucursal.json())).toBe(412);
    expect(sucursal.json().detail).toContain("branches");
  });

  it("también bloquea un mensaje nuevo al llegar al tope", async () => {
    const mensaje = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers: headersCupo,
      payload: {
        patientId: "00000000-0000-4000-8000-000000000000",
        channel: "email",
        templateCode: "x",
      },
    });
    expect(mensaje.statusCode, JSON.stringify(mensaje.json())).toBe(412);
    expect(mensaje.json().detail).toContain("messages_month");
  });

  it("también bloquea un archivo nuevo al llegar al tope de almacenamiento", async () => {
    const archivo = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers: headersCupo,
      payload: {
        ownerType: "tenant",
        ownerId: "00000000-0000-4000-8000-000000000000",
        filename: "cupo.pdf",
        contentType: "application/pdf",
        content: Buffer.from("%PDF-1.4 contenido de prueba").toString("base64"),
      },
    });
    expect(archivo.statusCode, JSON.stringify(archivo.json())).toBe(412);
    expect(archivo.json().detail).toContain("storage_mb");
  });

  it("un negocio sin suscripción no tiene tope", async () => {
    const tenantLibre = `b1111000-3333-4333-8333-${Date.now().toString().slice(-12)}`;
    const headersLibre = (await crearSesionDePrueba(app, tenantLibre)).headers;
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersLibre,
      payload: { fullName: "Sin Plan", document: `S${Date.now().toString().slice(-8)}` },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(201);
  });
});

describe("alerta al acercarse al cupo de mensajes (COM-09, HU-058)", () => {
  const tenantAlerta = `b1111000-4444-4444-8444-${Date.now().toString().slice(-12)}`;
  let headersAlerta: Record<string, string>;

  beforeAll(async () => {
    headersAlerta = (await crearSesionDePrueba(app, tenantAlerta)).headers;
    const { withPlatformTx, withTenantTx } = await import("@aurea/db");
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.plan (id, code, name, price_minor, currency)
         VALUES (gen_random_uuid(), 'cupo-mensajes', 'Cupo mensajes', 100000, 'ARS')
         ON CONFLICT (code) DO NOTHING`,
      );
      await tx.query(
        `INSERT INTO platform.plan_limit (plan_code, metric, limit_value) VALUES
           ('cupo-mensajes', 'messages_month', 5),
           ('cupo-mensajes', 'patients', 1000),
           ('cupo-mensajes', 'branches', 10),
           ('cupo-mensajes', 'storage_mb', 1000),
           ('cupo-mensajes', 'seats', 10)
         ON CONFLICT (plan_code, metric) DO UPDATE SET limit_value = excluded.limit_value`,
      );
    });
    await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers: headersAlerta,
      payload: { planCode: "cupo-mensajes", price: "100.00", seats: 1 },
    });

    // 4 de 5 (80 % del cupo): directo por SQL, no importa el contenido, solo que cuenten como
    // mensajes de este mes para `billing.usage`.
    await withTenantTx({ tenantId: tenantAlerta as never }, async (tx) => {
      for (let i = 0; i < 4; i += 1) {
        await tx.query(
          `INSERT INTO comms.message (tenant_id, id, channel, kind, to_address, body, status)
           VALUES ($1, gen_random_uuid(), 'email', 'transactional', 'x@x.com', 'cuerpo', 'queued')`,
          [tenantAlerta],
        );
      }
    });
  });

  it("al 80% del cupo de mensajes, GET /v1/billing/usage avisa con nearLimit", async () => {
    const respuesta = await app.inject({
      method: "GET",
      url: "/v1/billing/usage",
      headers: headersAlerta,
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(200);
    const fila = respuesta
      .json()
      .usage.find((u: { metric: string }) => u.metric === "messages_month");
    expect(fila.used).toBe(4);
    expect(fila.check.allowed).toBe(true);
    expect(fila.check.nearLimit).toBe(true);
  });

  it("las demás métricas, lejos de su cupo, no avisan", async () => {
    const respuesta = await app.inject({
      method: "GET",
      url: "/v1/billing/usage",
      headers: headersAlerta,
    });
    const fila = respuesta.json().usage.find((u: { metric: string }) => u.metric === "patients");
    expect(fila.check.nearLimit).toBe(false);
  });
});
