/**
 * Pruebas de aceptación del pago de saldo con Mercado Pago (POR-04, HU-053).
 *
 * El proveedor va detrás de `MemoryAdapter`: nadie le pega a la API real de Mercado Pago en una
 * prueba. El webhook se simula llamando directamente a la ruta, como lo haría el proveedor.
 */
import { MemoryAdapter, setPaymentPort } from "@aurea/module-payments";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `90a7b000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let patientId = "";
let portalToken = "";
let puerto: MemoryAdapter;

async function darSaldo(amount: string): Promise<void> {
  const cargo = await app.inject({
    method: "POST",
    url: "/v1/finance/charges",
    headers,
    payload: { saleId: crypto.randomUUID(), patientId, amount },
  });
  expect(cargo.statusCode, JSON.stringify(cargo.json())).toBe(201);
}

async function emitirTokenPortal(): Promise<string> {
  const emision = await app.inject({
    method: "POST",
    url: "/v1/portal/tokens",
    headers,
    payload: { patientId },
  });
  expect(emision.statusCode, JSON.stringify(emision.json())).toBe(201);
  return emision.json().token;
}

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Pago Prueba", document: `PP${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  // sucursal activa: el pago del saldo se le atribuye a la primera que encuentre
  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Pagos SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-1`,
      taxCondition: "responsable_inscripto",
    },
  });
  await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Pagos",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
});

beforeEach(() => {
  puerto = new MemoryAdapter();
  setPaymentPort(puerto);
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("pago de saldo con Mercado Pago", () => {
  it("sin saldo pendiente, no se puede iniciar un pago", async () => {
    portalToken = await emitirTokenPortal();
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(412);
  });

  it("paga su saldo y la cuenta se actualiza sola al aprobarse el webhook", async () => {
    await darSaldo("500.00");
    portalToken = await emitirTokenPortal();

    const saldoAntes = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const balanceAntes = BigInt(saldoAntes.json().balanceMinor);
    expect(balanceAntes).toBeGreaterThan(0n);

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    expect(inicio.statusCode, JSON.stringify(inicio.json())).toBe(201);
    const { paymentIntentId, initPoint } = inicio.json();
    expect(typeof initPoint).toBe("string");
    expect(initPoint.length).toBeGreaterThan(0);

    const providerPaymentId = "mp-pago-1";
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor: balanceAntes,
      externalReference: paymentIntentId,
    });

    const webhook = await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    expect(webhook.statusCode).toBe(200);

    const saldoDespues = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    expect(BigInt(saldoDespues.json().balanceMinor)).toBe(0n);

    const invariantes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    expect(invariantes.statusCode).toBe(200);
  });

  it("el webhook es idempotente: avisar dos veces no acredita dos veces", async () => {
    await darSaldo("200.00");
    portalToken = await emitirTokenPortal();

    const saldo = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const balance = BigInt(saldo.json().balanceMinor);

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    const providerPaymentId = "mp-pago-2";
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor: balance,
      externalReference: paymentIntentId,
    });

    await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });

    const saldoFinal = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    expect(BigInt(saldoFinal.json().balanceMinor)).toBe(0n);
  });

  it("un pago rechazado no toca la cuenta", async () => {
    await darSaldo("150.00");
    portalToken = await emitirTokenPortal();

    const saldoAntes = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const balanceAntes = BigInt(saldoAntes.json().balanceMinor);

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    const providerPaymentId = "mp-pago-3";
    puerto.simulate(providerPaymentId, {
      status: "rejected",
      amountMinor: balanceAntes,
      externalReference: paymentIntentId,
    });

    const webhook = await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    expect(webhook.statusCode).toBe(200);

    const saldoDespues = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    expect(BigInt(saldoDespues.json().balanceMinor)).toBe(balanceAntes);
  });

  it("un aviso que no corresponde a ningún intento conocido igual responde 200", async () => {
    const providerPaymentId = "mp-pago-desconocido";
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor: 1000n,
      externalReference: "00000000-0000-0000-0000-000000000000",
    });
    const webhook = await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    expect(webhook.statusCode).toBe(200);
  });
});

describe("conciliación con Mercado Pago (COB-07, HU-059)", () => {
  const tokenOperador = `prueba-reconcile-${Date.now().toString(36)}-${"x".repeat(24)}`;
  const authOperador = { authorization: `Bearer ${tokenOperador}` };
  const desde = "2000-01-01";
  const hasta = "2100-01-01";

  beforeAll(async () => {
    const { withPlatformTx } = await import("@aurea/db");
    const { hashToken } = await import("@aurea/module-platform");
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.operator (id, email, name, token_hash, active)
         VALUES (gen_random_uuid(), $1, 'Operador de conciliación', $2, true)
         ON CONFLICT (email) DO UPDATE SET token_hash = EXCLUDED.token_hash, active = true`,
        [`prueba-reconcile-${Date.now()}@aurea.local`, hashToken(tokenOperador)],
      );
    });
  });

  it("rechaza sin token de operador", async () => {
    const respuesta = await app.inject({
      method: "GET",
      url: `/v1/payments/reconcile?from=${desde}&to=${hasta}`,
    });
    expect(respuesta.statusCode).toBe(401);
  });

  it("un pago aprobado y ya pagado en el sistema no es un hueco", async () => {
    await darSaldo("300.00");
    portalToken = await emitirTokenPortal();
    const saldo = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const balance = BigInt(saldo.json().balanceMinor);

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    const providerPaymentId = `mp-ok-${Date.now()}`;
    puerto.simulate(
      providerPaymentId,
      { status: "approved", amountMinor: balance, externalReference: paymentIntentId },
      new Date().toISOString(),
    );
    await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });

    const conciliacion = await app.inject({
      method: "GET",
      url: `/v1/payments/reconcile?from=${desde}&to=${hasta}`,
      headers: authOperador,
    });
    expect(conciliacion.statusCode, JSON.stringify(conciliacion.json())).toBe(200);
    const huecos = conciliacion
      .json()
      .gaps.map((g: { providerPaymentId: string }) => g.providerPaymentId);
    expect(huecos).not.toContain(providerPaymentId);
  });

  it("un pago aprobado sin ningún payment_intent aparece como hueco sin negocio conocido", async () => {
    const providerPaymentId = `mp-huerfano-${Date.now()}`;
    puerto.simulate(
      providerPaymentId,
      { status: "approved", amountMinor: 777_00n, externalReference: null },
      new Date().toISOString(),
    );

    const conciliacion = await app.inject({
      method: "GET",
      url: `/v1/payments/reconcile?from=${desde}&to=${hasta}`,
      headers: authOperador,
    });
    expect(conciliacion.statusCode, JSON.stringify(conciliacion.json())).toBe(200);
    const hueco = conciliacion
      .json()
      .gaps.find((g: { providerPaymentId: string }) => g.providerPaymentId === providerPaymentId);
    expect(hueco).toMatchObject({ reason: "missing", tenantId: null });
  });

  it("un pago aprobado cuyo intento quedó pendiente aparece como hueco con el negocio correcto", async () => {
    await darSaldo("150.00");
    portalToken = await emitirTokenPortal();

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    // nunca se llama al webhook: el payment_intent queda en "pending", pero Mercado Pago ya lo
    // tiene como aprobado — exactamente el caso que esta historia tiene que encontrar.
    const providerPaymentId = `mp-pendiente-${Date.now()}`;
    puerto.simulate(
      providerPaymentId,
      { status: "approved", amountMinor: 15000n, externalReference: paymentIntentId },
      new Date().toISOString(),
    );

    const conciliacion = await app.inject({
      method: "GET",
      url: `/v1/payments/reconcile?from=${desde}&to=${hasta}`,
      headers: authOperador,
    });
    expect(conciliacion.statusCode, JSON.stringify(conciliacion.json())).toBe(200);
    const hueco = conciliacion
      .json()
      .gaps.find((g: { providerPaymentId: string }) => g.providerPaymentId === providerPaymentId);
    expect(hueco).toMatchObject({ reason: "status_mismatch", tenantId });
  });
});
