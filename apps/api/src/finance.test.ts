/**
 * Pruebas de aceptación de finanzas: cargo, cobro, saldo, caja y el invariante del libro.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `f1a4ce00-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

let patientId = "";
let cashSessionId = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Caja Prueba", document: `F${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("finanzas", () => {
  it("abre la caja con fondo inicial", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers,
      payload: { branchId: BRANCH, opening: "500.00" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    cashSessionId = response.json().cashSessionId;
  });

  it("no permite dos cajas abiertas en la misma sucursal", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers,
      payload: { branchId: BRANCH, opening: "100.00" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("registra el cargo de una venta y deja saldo deudor", async () => {
    const cargo = await app.inject({
      method: "POST",
      url: "/v1/finance/charges",
      headers,
      payload: { saleId: "11111111-1111-4111-8111-111111111111", patientId, amount: "750.00" },
    });
    expect(cargo.statusCode, JSON.stringify(cargo.json())).toBe(201);

    const cuenta = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(cuenta.json().balanceMinor).toBe("75000");
  });

  it("el cargo es idempotente: el mismo saleId no duplica", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/finance/charges",
      headers,
      payload: { saleId: "11111111-1111-4111-8111-111111111111", patientId, amount: "750.00" },
    });
    const cuenta = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(cuenta.json().balanceMinor).toBe("75000");
  });

  it("un cobro en efectivo baja el saldo del cliente", async () => {
    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "cash", amount: "500.00" },
    });
    expect(pago.statusCode, JSON.stringify(pago.json())).toBe(201);

    const cuenta = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(cuenta.json().balanceMinor).toBe("25000");
  });

  it("el resumen de caja suma el efectivo y calcula el esperado", async () => {
    const resumen = await app.inject({
      method: "GET",
      url: `/v1/finance/cash/${cashSessionId}`,
      headers,
    });
    expect(resumen.json().byMethod.cash).toBe("50000");
    expect(resumen.json().expectedCashMinor).toBe("100000");
  });

  it("un faltante sin motivo no cierra la caja", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/close`,
      headers,
      payload: { counted: "950.00" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("motivo");
  });

  it("con motivo, el faltante cierra y queda registrado", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/close`,
      headers,
      payload: { counted: "950.00", reason: "se pagó un envío" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().differenceMinor).toBe("-5000");
    expect(response.json().kind).toBe("short");
  });

  it("el libro no tiene asientos desbalanceados", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/finance/invariants",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().unbalanced).toEqual([]);
  });

  it("el libro es inmutable: no se puede editar un asiento", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const error = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      try {
        await tx.query("UPDATE finance.journal_entry SET memo = 'cambiado' WHERE tenant_id = $1", [
          tenantId,
        ]);
        return null;
      } catch (caught) {
        return caught as { message?: string };
      }
    });
    // lo que importa es el hecho: la edición se rechaza, sin importar la redacción del mensaje
    expect(error, "la edición de un asiento debe fallar").not.toBeNull();

    const intactos = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT count(*)::int AS n FROM finance.journal_entry WHERE memo = 'cambiado'",
      );
      return rows[0].n as number;
    });
    expect(intactos).toBe(0);
  });
});
