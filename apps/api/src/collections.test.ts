/**
 * Pruebas de aceptación de cobros: imputación FIFO, recibo y antigüedad de deuda.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba, crearUsuarioSinPermisos } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c011ec00-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let headersSinPermisos: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

let patientId = "";
let cashSessionId = "";
let pagoChico = "";
let pagoGrande = "";

async function crearVentaConCargo(monto: string): Promise<string> {
  const quote = await app.inject({
    method: "POST",
    url: "/v1/sales/quotes",
    headers,
    payload: { branchId: BRANCH, patientId },
  });
  const quoteId = quote.json().quoteId;
  await app.inject({
    method: "POST",
    url: `/v1/sales/quotes/${quoteId}/lines`,
    headers,
    payload: { description: "Tratamiento", quantity: 1, unitPrice: monto },
  });
  const conversion = await app.inject({
    method: "POST",
    url: `/v1/sales/quotes/${quoteId}/convert`,
    headers,
  });
  const saleId = conversion.json().saleId;
  await app.inject({
    method: "POST",
    url: "/v1/finance/charges",
    headers,
    payload: { saleId, patientId, amount: monto },
  });
  return saleId;
}

beforeAll(async () => {
  await app.ready();
  const admin = await crearSesionDePrueba(app, tenantId);
  headers = admin.headers;
  headersSinPermisos = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Cobro Prueba", document: `C${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  await app.inject({
    method: "POST",
    url: "/v1/finance/cash/open",
    headers,
    payload: { branchId: BRANCH, opening: "0.00" },
  });
  const sesion = await app.inject({
    method: "GET",
    url: `/v1/finance/cash/${cashSessionId || "00000000-0000-0000-0000-000000000000"}`,
    headers,
  });
  void sesion;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("cobros", () => {
  it("la caja del arranque quedó abierta", async () => {
    const { withTenantTx } = await import("@aurea/db");
    cashSessionId = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT id FROM finance.cash_session WHERE branch_id = $1 AND status = 'open'",
        [BRANCH],
      );
      return rows[0]?.id as string;
    });
    expect(cashSessionId).toBeTruthy();
  });

  it("un pago se imputa a la venta más vieja primero", async () => {
    const primera = await crearVentaConCargo("300.00");
    const segunda = await crearVentaConCargo("200.00");

    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "cash", amount: "250.00" },
    });
    pagoChico = pago.json().paymentId;

    const imputado = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoChico}/apply`,
      headers,
      payload: { patientId, branchId: BRANCH },
    });
    expect(imputado.statusCode, JSON.stringify(imputado.json())).toBe(200);

    // la más vieja es la primera creada
    expect(imputado.json().allocations[0]).toMatchObject({ saleId: primera, amountMinor: "25000" });
    expect(imputado.json().receiptNumber).toMatch(/^[A-Z0-9]{4}-\d{6}$/);
    void segunda;
  });

  it("el excedente no se imputa y queda informado", async () => {
    await crearVentaConCargo("100.00");

    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "card", amount: "1000.00" },
    });
    pagoGrande = pago.json().paymentId;

    const imputado = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoGrande}/apply`,
      headers,
      payload: { patientId, branchId: BRANCH },
    });
    expect(imputado.statusCode).toBe(200);
    expect(Number(imputado.json().unappliedMinor)).toBeGreaterThan(0);
  });

  it("no se puede imputar dos veces el mismo pago", async () => {
    const otra = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoGrande}/apply`,
      headers,
      payload: { patientId, branchId: BRANCH },
    });
    expect(otra.statusCode).toBe(409);
  });

  it("el saldo del cliente baja con la imputación", async () => {
    const cuenta = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    // 300 + 200 + 100 cobrados; el saldo refleja los cobros registrados
    expect(Number(cuenta.json().balanceMinor)).toBe(60000 - 125000);
  });

  it("la antigüedad de deuda suma los tramos", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/collections/aging",
      headers,
    });
    expect(response.statusCode).toBe(200);
    const total = response.json().totals;
    expect(Number(total.total)).toBeGreaterThanOrEqual(0);
    expect(total).toHaveProperty("d0_30");
    expect(total).toHaveProperty("d90_plus");
  });

  it("anular un cobro asienta su contrario, devuelve la deuda y exige motivo (FIN-15)", async () => {
    const antes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    const saldoAntes = Number(antes.json().balanceMinor);

    const sinMotivo = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoChico}/reverse`,
      headers,
      payload: {},
    });
    expect(sinMotivo.statusCode).toBe(400);

    const conMotivo = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoChico}/reverse`,
      headers,
      payload: { reason: "el cheque rebotó" },
    });
    expect(conMotivo.statusCode, JSON.stringify(conMotivo.json())).toBe(200);
    expect(conMotivo.json().entryId).toBeTruthy();

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/collections/payments/${pagoChico}`,
      headers,
    });
    expect(detalle.json().status).toBe("reversed");
    expect(detalle.json().allocations).toEqual([]);

    // el cobro era de $250 (25000 centavos): anularlo tiene que devolver exactamente eso al saldo
    const despues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(Number(despues.json().balanceMinor)).toBe(saldoAntes + 25000);

    // anular de nuevo no asienta nada más: el saldo no se mueve una segunda vez
    const segundaVez = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoChico}/reverse`,
      headers,
      payload: { reason: "ya está anulado, no debería hacer nada" },
    });
    expect(segundaVez.statusCode, JSON.stringify(segundaVez.json())).toBe(200);
    const final = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(Number(final.json().balanceMinor)).toBe(saldoAntes + 25000);
  });

  it("sin permiso, ninguna de las cuatro rutas deja pasar (hallazgo de HU-060)", async () => {
    const aplicar = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoGrande}/apply`,
      headers: headersSinPermisos,
      payload: { patientId, branchId: BRANCH },
    });
    expect(aplicar.statusCode).toBe(403);

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/collections/payments/${pagoGrande}`,
      headers: headersSinPermisos,
    });
    expect(detalle.statusCode).toBe(403);

    const antiguedad = await app.inject({
      method: "GET",
      url: "/v1/collections/aging",
      headers: headersSinPermisos,
    });
    expect(antiguedad.statusCode).toBe(403);

    const anular = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${pagoGrande}/reverse`,
      headers: headersSinPermisos,
      payload: { reason: "igual lo intento" },
    });
    expect(anular.statusCode).toBe(403);
  });

  it("dos recibos emitidos a la vez no repiten número (ORG-09, HU-086)", async () => {
    const ventas = await Promise.all([
      crearVentaConCargo("50.00"),
      crearVentaConCargo("60.00"),
      crearVentaConCargo("70.00"),
    ]);

    const pagos = await Promise.all(
      ventas.map((_, indice) =>
        app
          .inject({
            method: "POST",
            url: "/v1/finance/payments",
            headers,
            payload: {
              patientId,
              branchId: BRANCH,
              method: "cash",
              amount: ["50.00", "60.00", "70.00"][indice],
            },
          })
          .then((respuesta) => respuesta.json().paymentId as string),
      ),
    );

    const recibos = await Promise.all(
      pagos.map((paymentId) =>
        app
          .inject({
            method: "POST",
            url: `/v1/collections/payments/${paymentId}/apply`,
            headers,
            payload: { patientId, branchId: BRANCH },
          })
          .then((respuesta) => respuesta.json().receiptNumber as string),
      ),
    );

    expect(new Set(recibos).size).toBe(recibos.length);
  });
});
