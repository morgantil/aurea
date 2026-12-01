/**
 * Pruebas de aceptación de alta y legajo de profesionales (HU-025, HU-031 ampliación RRH-01).
 *
 * No existía ningún archivo de pruebas para esto a pesar de que la historia estaba "lista": se
 * escribe ahora, al tocar el código para agregar el legajo (regla 3 de `AGENTS.md`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `9ad00000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO app.legal_entity (tenant_id, id, legal_name, tax_id, tax_condition)
       VALUES ($1, gen_random_uuid(), 'Legajo SRL', $2, 'monotributo')`,
      [tenantId, `${Date.now()}`],
    );
    const entidad = await tx.query("SELECT id FROM app.legal_entity WHERE tenant_id = $1", [
      tenantId,
    ]);
    await tx.query(
      `INSERT INTO app.branch (tenant_id, id, legal_entity_id, name)
       VALUES ($1, $2, $3, 'Sede Única') ON CONFLICT (tenant_id, id) DO NOTHING`,
      [tenantId, BRANCH, entidad.rows[0].id],
    );
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("alta de profesionales", () => {
  it("rechaza un nombre sin apellido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/professionals",
      headers,
      payload: { fullName: "Sofia", branchId: BRANCH },
    });
    expect(response.statusCode).toBe(400);
  });

  it("da de alta con su legajo y aparece listado con esos datos", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/scheduling/professionals",
      headers,
      payload: {
        fullName: "Sofía Ruiz",
        branchId: BRANCH,
        specialty: "Dermatología",
        document: "30111222",
        licenseNumber: "MN 12345",
        hireDate: "2024-03-01",
      },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const professionalId = alta.json().professionalId;

    const lista = await app.inject({
      method: "GET",
      url: "/v1/staff/professionals",
      headers,
    });
    const fila = lista.json().professionals.find((p: { id: string }) => p.id === professionalId);
    expect(fila).toMatchObject({
      full_name: "Sofía Ruiz",
      specialty: "Dermatología",
      document: "30111222",
      license_number: "MN 12345",
      hire_date: "2024-03-01",
    });
  });

  it("edita el legajo sin tocar lo que no se manda", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/scheduling/professionals",
      headers,
      payload: { fullName: "Bruno Pérez", branchId: BRANCH, document: "30999888" },
    });
    const professionalId = alta.json().professionalId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/scheduling/professionals/${professionalId}`,
      headers,
      payload: { specialty: "Cosmetología", licenseNumber: "MN 99999" },
    });
    expect(edicion.statusCode, JSON.stringify(edicion.json())).toBe(200);

    const lista = await app.inject({
      method: "GET",
      url: "/v1/staff/professionals",
      headers,
    });
    const fila = lista.json().professionals.find((p: { id: string }) => p.id === professionalId);
    expect(fila).toMatchObject({
      full_name: "Bruno Pérez",
      specialty: "Cosmetología",
      document: "30999888",
      license_number: "MN 99999",
    });
  });

  it("sin ningún dato para cambiar, se rechaza", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/scheduling/professionals",
      headers,
      payload: { fullName: "Carla Sosa", branchId: BRANCH },
    });
    const response = await app.inject({
      method: "PATCH",
      url: `/v1/scheduling/professionals/${alta.json().professionalId}`,
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });
});
