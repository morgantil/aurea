/**
 * Pruebas de aceptación de fichaje (RRH-05, HU-044).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba, crearUsuarioSinPermisos } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `44440000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
const BRANCH = "44440000-0000-4000-8000-00000000000a";
const PROFESSIONAL = "44440000-3333-4333-8333-44440000a9e9";

let headers: Record<string, string>;
let sinPermisos: Record<string, string>;
let entryId = "";

beforeAll(async () => {
  await app.ready();
  const admin = await crearSesionDePrueba(app, tenantId);
  headers = admin.headers;
  sinPermisos = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, (tx) =>
    tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1, $2, $3, 'Fichaje Prueba') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    ),
  );
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("fichaje (RRH-05, HU-044)", () => {
  it("ficha entrada y salida", async () => {
    const entrada = await app.inject({
      method: "POST",
      url: "/v1/hr/time-entries",
      headers,
      payload: { professionalId: PROFESSIONAL, kind: "check_in" },
    });
    expect(entrada.statusCode, JSON.stringify(entrada.json())).toBe(201);
    entryId = entrada.json().id;

    const salida = await app.inject({
      method: "POST",
      url: "/v1/hr/time-entries",
      headers,
      payload: { professionalId: PROFESSIONAL, kind: "check_out" },
    });
    expect(salida.statusCode, JSON.stringify(salida.json())).toBe(201);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/hr/time-entries?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(listado.statusCode).toBe(200);
    expect(listado.json().entries).toHaveLength(2);
    expect(listado.json().entries.every((e: { status: string }) => e.status === "active")).toBe(
      true,
    );
  });

  it("sin el permiso de fichaje, no se puede fichar", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/hr/time-entries",
      headers: sinPermisos,
      payload: { professionalId: PROFESSIONAL, kind: "check_in" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("corregir sin motivo se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/hr/time-entries/${entryId}/correct`,
      headers,
      payload: { recordedAt: new Date().toISOString() },
    });
    expect(response.statusCode).toBe(400);
  });

  it("sin el permiso de corrección, no se puede corregir", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/hr/time-entries/${entryId}/correct`,
      headers: sinPermisos,
      payload: { recordedAt: new Date().toISOString(), reason: "motivo" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("corregir conserva el original y vincula la corrección", async () => {
    const nuevaHora = new Date(Date.now() - 60_000).toISOString();
    const correccion = await app.inject({
      method: "POST",
      url: `/v1/hr/time-entries/${entryId}/correct`,
      headers,
      payload: { recordedAt: nuevaHora, reason: "se cargó la hora equivocada" },
    });
    expect(correccion.statusCode, JSON.stringify(correccion.json())).toBe(201);
    const correccionId = correccion.json().id;

    const listado = await app.inject({
      method: "GET",
      url: `/v1/hr/time-entries?professionalId=${PROFESSIONAL}`,
      headers,
    });
    const entries = listado.json().entries as {
      id: string;
      status: string;
      corrects_id: string | null;
      correction_reason: string | null;
    }[];

    const original = entries.find((e) => e.id === entryId);
    expect(original?.status).toBe("superseded");

    const nueva = entries.find((e) => e.id === correccionId);
    expect(nueva?.corrects_id).toBe(entryId);
    expect(nueva?.correction_reason).toBe("se cargó la hora equivocada");
  });

  it("no se puede corregir dos veces el mismo fichaje ya corregido", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/hr/time-entries/${entryId}/correct`,
      headers,
      payload: { recordedAt: new Date().toISOString(), reason: "otra vez" },
    });
    expect(response.statusCode).toBe(409);
  });
});

describe("evaluación de desempeño (RRH-07, HU-046)", () => {
  it("se registra una evaluación con sus criterios y queda con el evaluador", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/hr/performance-reviews",
      headers,
      payload: {
        professionalId: PROFESSIONAL,
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
        criteria: [
          { name: "puntualidad", score: 4, comment: "llega siempre a horario" },
          { name: "satisfacción del paciente", score: 5 },
        ],
        overallComment: "muy buen semestre",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);

    const lista = await app.inject({
      method: "GET",
      url: `/v1/hr/performance-reviews?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().reviews).toHaveLength(1);
    const review = lista.json().reviews[0];
    expect(review.evaluator_id).toBe(headers["x-user-id"]);
    expect(review.criteria).toEqual([
      { name: "puntualidad", score: 4, comment: "llega siempre a horario" },
      { name: "satisfacción del paciente", score: 5 },
    ]);
  });

  it("sin criterios se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/hr/performance-reviews",
      headers,
      payload: {
        professionalId: PROFESSIONAL,
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
        criteria: [],
      },
    });
    expect(response.statusCode).toBe(400);
  });

  it("con el fin del período antes del inicio se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/hr/performance-reviews",
      headers,
      payload: {
        professionalId: PROFESSIONAL,
        periodStart: "2026-06-30",
        periodEnd: "2026-01-01",
        criteria: [{ name: "puntualidad", score: 3 }],
      },
    });
    expect(response.statusCode).toBe(400);
  });

  it("sin el permiso, no se puede registrar ni ver evaluaciones", async () => {
    const registrar = await app.inject({
      method: "POST",
      url: "/v1/hr/performance-reviews",
      headers: sinPermisos,
      payload: {
        professionalId: PROFESSIONAL,
        periodStart: "2026-01-01",
        periodEnd: "2026-06-30",
        criteria: [{ name: "puntualidad", score: 3 }],
      },
    });
    expect(registrar.statusCode).toBe(403);

    const ver = await app.inject({
      method: "GET",
      url: `/v1/hr/performance-reviews?professionalId=${PROFESSIONAL}`,
      headers: sinPermisos,
    });
    expect(ver.statusCode).toBe(403);
  });

  it("las evaluaciones se listan con la más reciente primero", async () => {
    const segunda = await app.inject({
      method: "POST",
      url: "/v1/hr/performance-reviews",
      headers,
      payload: {
        professionalId: PROFESSIONAL,
        periodStart: "2026-07-01",
        periodEnd: "2026-12-31",
        criteria: [{ name: "puntualidad", score: 5 }],
      },
    });
    expect(segunda.statusCode, JSON.stringify(segunda.json())).toBe(201);

    const lista = await app.inject({
      method: "GET",
      url: `/v1/hr/performance-reviews?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(lista.json().reviews).toHaveLength(2);
    expect(lista.json().reviews[0].period_start).toBe("2026-07-01");
    expect(lista.json().reviews[1].period_start).toBe("2026-01-01");
  });
});
