/**
 * Pruebas de aceptación de finanzas: cargo, cobro, saldo, caja y el invariante del libro.
 */
import { FakeFiscalProvider, type FiscalPort, setFiscalPort } from "@aurea/module-finance";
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

  it("el cierre queda en la auditoría de la entidad con el detalle del arqueo", async () => {
    const historial = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/cash_session/${cashSessionId}`,
      headers,
    });
    expect(historial.statusCode, JSON.stringify(historial.json())).toBe(200);
    const cierre = historial
      .json()
      .history.find((fila: { action: string }) => fila.action === "finance.cash.closed");
    expect(cierre).toBeDefined();
    expect(cierre.detail).toMatchObject({ differenceMinor: "-5000", countedMinor: "95000" });
    expect(cierre.actor_user_id).toBeTruthy();
    expect(cierre.created_at).toBeTruthy();
  });

  it("una caja cerrada no acepta un cobro nuevo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "cash", amount: "10.00" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("reabr");
  });

  it("sin el permiso de reapertura, se rechaza con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/reopen`,
      headers: sinPermiso.headers,
      payload: { reason: "igual lo intento" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("la reapertura exige un motivo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/reopen`,
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });

  it("reabre la caja con motivo: vuelve a abierta y acepta cobros otra vez", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/reopen`,
      headers,
      payload: { reason: "faltaba registrar un cobro tardío" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
  });
});

describe("costo financiero por medio de pago (FIN-07)", () => {
  const SUCURSAL_A = "cccccccc-0000-4000-8000-00000000000a";
  const SUCURSAL_B = "cccccccc-0000-4000-8000-00000000000b";
  let pacienteId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Costo Financiero", document: `CF${Date.now().toString().slice(-7)}` },
    });
    pacienteId = paciente.json().patientId;
  });

  it("configurar el costo de un medio y cobrar con él genera el asiento del costo", async () => {
    const config = await app.inject({
      method: "POST",
      url: "/v1/finance/payment-methods/card/cost",
      headers,
      payload: { costBps: 290 },
    });
    expect(config.statusCode, JSON.stringify(config.json())).toBe(201);

    const listado = await app.inject({
      method: "GET",
      url: "/v1/finance/payment-methods",
      headers,
    });
    expect(
      (listado.json().methods as { method: string; cost_bps: number }[]).find(
        (m) => m.method === "card",
      )?.cost_bps,
    ).toBe(290);

    const cobro = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId: pacienteId, branchId: SUCURSAL_A, method: "card", amount: "100.00" },
    });
    expect(cobro.statusCode, JSON.stringify(cobro.json())).toBe(201);
    expect(cobro.json().costMinor).toBe("290"); // 2,90% de $100,00
  });

  it("un medio sin costo configurado no genera ningún costo", async () => {
    const cobro = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: {
        patientId: pacienteId,
        branchId: SUCURSAL_A,
        method: "transfer",
        amount: "50.00",
      },
    });
    expect(cobro.statusCode, JSON.stringify(cobro.json())).toBe(201);
    expect(cobro.json().costMinor).toBe("0");
  });

  it("un medio deshabilitado para una sucursal no se puede usar ahí", async () => {
    const habilitar = await app.inject({
      method: "POST",
      url: "/v1/finance/payment-methods/card/branches",
      headers,
      payload: { branchId: SUCURSAL_A },
    });
    expect(habilitar.statusCode, JSON.stringify(habilitar.json())).toBe(201);

    const enOtra = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId: pacienteId, branchId: SUCURSAL_B, method: "card", amount: "10.00" },
    });
    expect(enOtra.statusCode, JSON.stringify(enOtra.json())).toBe(412);

    const listado = await app.inject({
      method: "GET",
      url: "/v1/finance/payment-methods/card/branches",
      headers,
    });
    expect(listado.json().branchIds).toEqual([SUCURSAL_A]);

    const quitar = await app.inject({
      method: "DELETE",
      url: `/v1/finance/payment-methods/card/branches/${SUCURSAL_A}`,
      headers,
    });
    expect(quitar.statusCode).toBe(204);

    const denuevo = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId: pacienteId, branchId: SUCURSAL_B, method: "card", amount: "10.00" },
    });
    expect(denuevo.statusCode, JSON.stringify(denuevo.json())).toBe(201);
  });

  it("rechaza configurar el costo sin permiso", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/finance/payment-methods/card/cost",
      headers: sinPermiso.headers,
      payload: { costBps: 100 },
    });
    expect(response.statusCode).toBe(403);
  });

  it("anular un cobro con costo financiero también reversa el costo (FIN-15)", async () => {
    const cobro = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId: pacienteId, branchId: SUCURSAL_B, method: "card", amount: "100.00" },
    });
    expect(cobro.statusCode, JSON.stringify(cobro.json())).toBe(201);
    expect(cobro.json().costMinor).toBe("290"); // 2,90% configurado al principio de este describe
    const paymentId = cobro.json().paymentId;

    const antes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${pacienteId}/account`,
      headers,
    });
    const saldoAntes = Number(antes.json().balanceMinor);

    const anulado = await app.inject({
      method: "POST",
      url: `/v1/collections/payments/${paymentId}/reverse`,
      headers,
      payload: { reason: "la tarjeta fue rechazada después" },
    });
    expect(anulado.statusCode, JSON.stringify(anulado.json())).toBe(200);
    expect(anulado.json().feeReversalEntryId).toBeTruthy();

    const despues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${pacienteId}/account`,
      headers,
    });
    expect(Number(despues.json().balanceMinor)).toBe(saldoAntes + 10000);
  });
});

describe("alcance de cartera en finanzas (HU-095)", () => {
  it("con alcance de cartera, no puede ver la cuenta corriente de un cliente ajeno", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const rep = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `cobrador-${Date.now()}`,
        name: "Cobrador con cartera",
        permissions: [{ permission: "finance.account.read", scope: "cartera" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: rep.userId, roleId: rol.json().roleId },
    });

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente Ajeno Finanzas" },
    });
    const ajenoId = ajeno.json().patientId;

    const intento = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${ajenoId}/account`,
      headers: rep.headers,
    });
    expect(intento.statusCode).toBe(404);

    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${ajenoId}/account`,
      headers: rep.headers,
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(200);

    const cobro = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "cash", amount: "10.00" },
    });
    expect(cobro.statusCode, JSON.stringify(cobro.json())).toBe(201);
  });

  it("la reapertura también queda auditada, y el cierre anterior se conserva", async () => {
    const historial = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/cash_session/${cashSessionId}`,
      headers,
    });
    const reapertura = historial
      .json()
      .history.find((fila: { action: string }) => fila.action === "finance.cash.reopened");
    expect(reapertura).toBeDefined();
    expect(reapertura.detail.reason).toBe("faltaba registrar un cobro tardío");
    expect(reapertura.detail.previousDifferenceMinor).toBe("-5000");

    const cierreViejo = historial
      .json()
      .history.find((fila: { action: string }) => fila.action === "finance.cash.closed");
    expect(cierreViejo, "el cierre anterior sigue en la bitácora, no se borra").toBeDefined();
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

describe("comprobante fiscal contra el adaptador simulado (COB-08/COB-09, HU-120)", () => {
  async function crearVenta(branchId: string, monto: string): Promise<string> {
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId, patientId },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Sesión fiscal de prueba", quantity: 1, unitPrice: monto },
    });
    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });
    expect(conversion.statusCode, JSON.stringify(conversion.json())).toBe(201);
    return conversion.json().saleId as string;
  }

  async function crearSucursalPropia(certificateExpiresAt?: string): Promise<string> {
    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers,
      payload: {
        legalName: `Entidad Fiscal ${Date.now()}`,
        taxId: "30000000007",
        taxCondition: "responsable_inscripto",
      },
    });
    expect(entidad.statusCode, JSON.stringify(entidad.json())).toBe(201);
    const legalEntityId = entidad.json().id;

    if (certificateExpiresAt) {
      const certificado = await app.inject({
        method: "PUT",
        url: `/v1/org/legal-entities/${legalEntityId}/certificate`,
        headers,
        payload: { expiresAt: certificateExpiresAt },
      });
      expect(certificado.statusCode, JSON.stringify(certificado.json())).toBe(200);
    }

    const sucursal = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers,
      payload: { name: `Sucursal Fiscal ${Date.now()}`, legalEntityId, fiscalPoint: "0001" },
    });
    expect(sucursal.statusCode, JSON.stringify(sucursal.json())).toBe(201);
    return sucursal.json().id as string;
  }

  it("sin certificado configurado, no se emite", async () => {
    const branchId = await crearSucursalPropia();
    const saleId = await crearVenta(branchId, "100.00");

    const emision = await app.inject({
      method: "POST",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
      headers,
    });
    expect(emision.statusCode, JSON.stringify(emision.json())).toBe(412);
  });

  it("con certificado vencido, tampoco se emite", async () => {
    const branchId = await crearSucursalPropia("2000-01-01");
    const saleId = await crearVenta(branchId, "100.00");

    const emision = await app.inject({
      method: "POST",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
      headers,
    });
    expect(emision.statusCode, JSON.stringify(emision.json())).toBe(412);
  });

  it("con certificado vigente, se emite, queda vinculado a la venta y consultable desde la cuenta del cliente", async () => {
    const vigencia = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const branchId = await crearSucursalPropia(vigencia);
    const saleId = await crearVenta(branchId, "150.00");

    const emision = await app.inject({
      method: "POST",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
      headers,
    });
    expect(emision.statusCode, JSON.stringify(emision.json())).toBe(201);
    expect(emision.json()).toMatchObject({ saleId, totalMinor: "15000" });
    expect(typeof emision.json().number).toBe("string");
    expect(typeof emision.json().cae).toBe("string");

    // no se puede emitir dos veces
    const repetida = await app.inject({
      method: "POST",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
      headers,
    });
    expect(repetida.statusCode).toBe(409);

    const porVenta = await app.inject({
      method: "GET",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
      headers,
    });
    expect(porVenta.statusCode, JSON.stringify(porVenta.json())).toBe(200);
    expect(porVenta.json().provider_number).toBe(emision.json().number);

    const porCliente = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/fiscal-invoices`,
      headers,
    });
    expect(porCliente.statusCode, JSON.stringify(porCliente.json())).toBe(200);
    expect(
      porCliente.json().fiscalInvoices.some((f: { sale_id: string }) => f.sale_id === saleId),
    ).toBe(true);
  });

  it("una venta sin ningún intento fiscal tiene estado 'none'", async () => {
    const branchId = await crearSucursalPropia();
    const saleId = await crearVenta(branchId, "50.00");

    const estado = await app.inject({
      method: "GET",
      url: `/v1/finance/sales/${saleId}/fiscal-invoice/status`,
      headers,
    });
    expect(estado.statusCode, JSON.stringify(estado.json())).toBe(200);
    expect(estado.json()).toEqual({ status: "none" });
  });

  it("COB-10: un rechazo del proveedor queda visible y reintentar sin duplicar el número", async () => {
    const vigencia = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const branchId = await crearSucursalPropia(vigencia);
    const saleId = await crearVenta(branchId, "200.00");

    class RechazaUnaVez extends FakeFiscalProvider implements FiscalPort {
      private rechazada = false;
      override async issueInvoice(input: Parameters<FiscalPort["issueInvoice"]>[0]) {
        if (!this.rechazada) {
          this.rechazada = true;
          throw new Error("proveedor fiscal caído");
        }
        return super.issueInvoice(input);
      }
    }
    setFiscalPort(new RechazaUnaVez());

    try {
      const rechazo = await app.inject({
        method: "POST",
        url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
        headers,
      });
      expect(rechazo.statusCode, JSON.stringify(rechazo.json())).toBe(502);
      expect(rechazo.json().code).toBe("PROVIDER_REJECTED");

      const pendiente = await app.inject({
        method: "GET",
        url: `/v1/finance/sales/${saleId}/fiscal-invoice/status`,
        headers,
      });
      expect(pendiente.statusCode, JSON.stringify(pendiente.json())).toBe(200);
      expect(pendiente.json()).toMatchObject({ status: "rejected", attempts: 1 });

      const reintento = await app.inject({
        method: "POST",
        url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
        headers,
      });
      expect(reintento.statusCode, JSON.stringify(reintento.json())).toBe(201);

      const emitido = await app.inject({
        method: "GET",
        url: `/v1/finance/sales/${saleId}/fiscal-invoice/status`,
        headers,
      });
      expect(emitido.statusCode, JSON.stringify(emitido.json())).toBe(200);
      expect(emitido.json()).toMatchObject({ status: "issued", number: reintento.json().number });

      // no quedó ningún intento rechazado pendiente, y no hay dos comprobantes para la misma venta
      const porVenta = await app.inject({
        method: "GET",
        url: `/v1/finance/sales/${saleId}/fiscal-invoice`,
        headers,
      });
      expect(porVenta.json().provider_number).toBe(reintento.json().number);
    } finally {
      setFiscalPort(new FakeFiscalProvider());
    }
  });
});

describe("reembolso de un cobro y última caja cerrada (HU-131)", () => {
  const SUCURSAL = "dddddddd-0000-4000-8000-00000000000d";
  let pacienteId = "";
  let sesionId = "";
  let pagoId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Reembolso Prueba", document: `RF${Date.now().toString().slice(-7)}` },
    });
    pacienteId = paciente.json().patientId;

    const apertura = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers,
      payload: { branchId: SUCURSAL, opening: "0.00" },
    });
    sesionId = apertura.json().cashSessionId;

    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId: pacienteId, branchId: SUCURSAL, method: "cash", amount: "300.00" },
    });
    pagoId = pago.json().paymentId;
  });

  it("sin caja cerrada en la sucursal, no hay ninguna para reabrir", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/finance/cash/branch/${SUCURSAL}/last-closed`,
      headers,
    });
    expect(response.statusCode).toBe(404);
  });

  it("el reembolso exige amount y reason", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/payments/${pagoId}/refund`,
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });

  it("sin el permiso de reembolso, se rechaza con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/finance/payments/${pagoId}/refund`,
      headers: sinPermiso.headers,
      payload: { amount: "100.00", reason: "igual lo intento" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("reembolsa parcialmente un cobro y baja el saldo del paciente a favor", async () => {
    const antes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${pacienteId}/account`,
      headers,
    });
    const saldoAntes = Number(antes.json().balanceMinor);

    const reembolso = await app.inject({
      method: "POST",
      url: `/v1/finance/payments/${pagoId}/refund`,
      headers,
      payload: { amount: "100.00", reason: "el paciente pagó de más" },
    });
    expect(reembolso.statusCode, JSON.stringify(reembolso.json())).toBe(200);
    expect(reembolso.json().entryId).toBeTruthy();

    const despues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${pacienteId}/account`,
      headers,
    });
    expect(Number(despues.json().balanceMinor)).toBe(saldoAntes + 10000);
  });

  it("al cerrar la caja de la sucursal, queda disponible para reabrir", async () => {
    const cierre = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${sesionId}/close`,
      headers,
      payload: { counted: "200.00", reason: "arqueo de prueba HU-131" },
    });
    expect(cierre.statusCode, JSON.stringify(cierre.json())).toBe(200);

    const ultima = await app.inject({
      method: "GET",
      url: `/v1/finance/cash/branch/${SUCURSAL}/last-closed`,
      headers,
    });
    expect(ultima.statusCode, JSON.stringify(ultima.json())).toBe(200);
    expect(ultima.json().cashSessionId).toBe(sesionId);
    expect(ultima.json().closedAt).toBeTruthy();
  });
});

describe("moneda del negocio en la capa de aplicación, no un literal (HU-149)", () => {
  // `x-tenant-currency` la resuelve en producción el `preHandler` de `apps/api/src/server.ts`
  // contra `app.setting` (HU-127); como este tenant no tiene esa configuración, el hook no toca
  // la cabecera y queda la que manda la prueba — exactamente lo que necesitamos para simular un
  // negocio que no factura en ARS sin tocar la lista blanca de `org` (ADR: solo ARS soportado hoy).
  const SUCURSAL = "eeeeeeee-0000-4000-8000-00000000000e";
  let headersUsd: Record<string, string>;
  let pacienteId = "";
  let saleId = "";

  async function monedaDeLaCuenta(code: string): Promise<string | undefined> {
    const { withTenantTx } = await import("@aurea/db");
    return withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT currency FROM finance.account WHERE code = $1", [
        code,
      ]);
      return rows[0]?.currency as string | undefined;
    });
  }

  beforeAll(async () => {
    // `headers` recién existe cuando corre el `beforeAll` del módulo: acá, no al evaluar el
    // cuerpo de este `describe` (que vitest ejecuta antes, al registrar las pruebas).
    headersUsd = { ...headers, "x-tenant-currency": "USD" };
    await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers: headersUsd,
      payload: { branchId: SUCURSAL, opening: "0.00" },
    });
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Moneda Prueba", document: `MD${Date.now().toString().slice(-7)}` },
    });
    pacienteId = paciente.json().patientId;
    saleId = "22222222-2222-4222-8222-222222222222";
  });

  it("un cargo con la moneda del negocio en USD no cae en ARS", async () => {
    const cargo = await app.inject({
      method: "POST",
      url: "/v1/finance/charges",
      headers: headersUsd,
      payload: { saleId, patientId: pacienteId, amount: "80.00" },
    });
    expect(cargo.statusCode, JSON.stringify(cargo.json())).toBe(201);
    expect(await monedaDeLaCuenta(`patient:${pacienteId}:USD`)).toBe("USD");
    // nunca se creó la cuenta del hardcodeo que esta historia corrige
    expect(await monedaDeLaCuenta(`patient:${pacienteId}:ARS`)).toBeUndefined();
  });

  it("un cobro en USD usa la misma cuenta del cliente que el cargo, no una partida en ARS", async () => {
    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers: headersUsd,
      payload: { patientId: pacienteId, branchId: SUCURSAL, method: "cash", amount: "30.00" },
    });
    expect(pago.statusCode, JSON.stringify(pago.json())).toBe(201);

    const { withTenantTx } = await import("@aurea/db");
    const pagoRow = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT currency FROM finance.payment WHERE id = $1", [
        pago.json().paymentId,
      ]);
      return rows[0];
    });
    expect(pagoRow?.currency).toBe("USD");

    const cuenta = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${pacienteId}/account`,
      headers: headersUsd,
    });
    // el saldo neta el cargo (8000) y el cobro (3000) en una única cuenta: si el cobro hubiera
    // caído en una cuenta "ARS" aparte, el cargo original seguiría intacto en 8000
    expect(cuenta.json().balanceMinor).toBe("5000");
  });

  it("el reembolso de ese cobro usa la moneda con la que se registró, no la del header actual", async () => {
    const pago = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers: headersUsd,
      payload: { patientId: pacienteId, branchId: SUCURSAL, method: "cash", amount: "10.00" },
    });
    const paymentId = pago.json().paymentId;

    // el header cambia después del cobro: el reembolso tiene que seguir cerrando en USD, la
    // moneda real del pago, no la que diga la cabecera en este momento.
    const reembolso = await app.inject({
      method: "POST",
      url: `/v1/finance/payments/${paymentId}/refund`,
      headers,
      payload: { amount: "10.00", reason: "prueba HU-149" },
    });
    expect(reembolso.statusCode, JSON.stringify(reembolso.json())).toBe(200);
    expect(await monedaDeLaCuenta(`cash:${SUCURSAL}:USD`)).toBe("USD");
  });
});
