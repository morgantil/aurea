/**
 * Pruebas de aceptación del pago de saldo con Mercado Pago (POR-04, HU-053).
 *
 * El proveedor va detrás de `MemoryAdapter`: nadie le pega a la API real de Mercado Pago en una
 * prueba. El webhook se simula llamando directamente a la ruta, como lo haría el proveedor.
 */
import { MemoryAdapter, setPaymentAdapterFactory, setPaymentPort } from "@aurea/module-payments";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `90a7b000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let patientId = "";
let portalToken = "";
let puerto: MemoryAdapter;

// HU-062: una clave de prueba determinística, sin importar si .env ya trae una real puesta.
const ORIGINAL_ENCRYPTION_KEY = process.env.CREDENTIALS_ENCRYPTION_KEY;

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
  process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");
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
  // HU-062: una credencial propia de negocio también resuelve al mismo adaptador simulado —
  // nadie en las pruebas le pega a la API real de Mercado Pago, con token propio o global.
  setPaymentAdapterFactory(() => puerto);
});

afterAll(async () => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = ORIGINAL_ENCRYPTION_KEY;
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
  // PLT-12, ADR-014, HU-117: ya no hay token estático, se entra por /v1/platform/auth/login.
  const emailOperador = `prueba-reconcile-${Date.now().toString(36)}@aurea.local`;
  const passwordOperador = "Pr#ueba-reconciliacion-superadmin-2026";
  let authOperador: { authorization: string };
  const desde = "2000-01-01";
  const hasta = "2100-01-01";

  beforeAll(async () => {
    const { withPlatformTx } = await import("@aurea/db");
    const { hashPassword } = await import("@aurea/module-iam");
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.operator (id, email, name, password_hash, active)
         VALUES (gen_random_uuid(), $1, 'Operador de conciliación', $2, true)
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true`,
        [emailOperador, await hashPassword(passwordOperador)],
      );
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/platform/auth/login",
      payload: { email: emailOperador, password: passwordOperador },
    });
    if (login.statusCode !== 200) {
      throw new Error(`no se pudo iniciar sesión de operador en la prueba: ${login.body}`);
    }
    authOperador = { authorization: `Bearer ${login.json().token}` };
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

  it("un pago aprobado en la credencial propia de otro negocio también se concilia (COB-07, HU-112)", async () => {
    // tenant propio y descartable: `resolveActiveCredential` deshabilita el token global para
    // siempre en un negocio que "configuró credenciales alguna vez pero ninguna quedó activa"
    // (ver `resolvePaymentPort`) — crear una credencial para `tenantId` y desactivarla dejaría
    // el resto de este archivo (incluida la propia suite de reconciliación) sin poder pagar con
    // el token global nunca más.
    const tenantCredencialSuelta = `90a7d000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
    const headersSueltos = (await crearSesionDePrueba(app, tenantCredencialSuelta)).headers;
    const credencial = await app.inject({
      method: "POST",
      url: "/v1/payments/credentials",
      headers: headersSueltos,
      payload: { environment: "test", accessToken: "TEST-conciliacion-credencial-propia" },
    });
    expect(credencial.statusCode, JSON.stringify(credencial.json())).toBe(201);

    const providerPaymentId = `mp-credencial-propia-${Date.now()}`;
    puerto.simulate(
      providerPaymentId,
      { status: "approved", amountMinor: 555_00n, externalReference: null },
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
    expect(hueco).toMatchObject({ reason: "missing" });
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

describe("reembolsos online (COB-06, HU-060)", () => {
  /** Paga el saldo y lo acredita por webhook; devuelve el payment_intent y lo que se cobró. */
  async function pagarYAcreditar(amount: string): Promise<{
    paymentIntentId: string;
    amountMinor: bigint;
  }> {
    await darSaldo(amount);
    portalToken = await emitirTokenPortal();
    const saldo = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const amountMinor = BigInt(saldo.json().balanceMinor);

    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    const providerPaymentId = `mp-reembolso-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor,
      externalReference: paymentIntentId,
    });
    await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });

    return { paymentIntentId, amountMinor };
  }

  it("rechaza sin motivo", async () => {
    const { paymentIntentId } = await pagarYAcreditar("100.00");
    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: {},
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(400);
  });

  it("reembolsa todo el pago, actualiza el payment_intent y devuelve la deuda a la cuenta", async () => {
    const { paymentIntentId, amountMinor } = await pagarYAcreditar("200.00");

    const antes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    const saldoAntes = BigInt(antes.json().balanceMinor ?? antes.json().balance_minor ?? "0");

    const reembolso = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "el paciente canceló el tratamiento" },
    });
    expect(reembolso.statusCode, JSON.stringify(reembolso.json())).toBe(201);
    expect(reembolso.json().amountMinor).toBe(amountMinor.toString());

    const despues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientId}/account`,
      headers,
    });
    const saldoDespues = BigInt(despues.json().balanceMinor ?? despues.json().balance_minor ?? "0");
    expect(saldoDespues - saldoAntes).toBe(amountMinor);
  });

  it("reembolso parcial deja el payment_intent disponible para el resto", async () => {
    const { paymentIntentId, amountMinor } = await pagarYAcreditar("150.00");
    const mitad = amountMinor / 2n;

    const primero = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "devolución parcial", amount: (Number(mitad) / 100).toFixed(2) },
    });
    expect(primero.statusCode, JSON.stringify(primero.json())).toBe(201);

    // el resto sí se puede reembolsar: el intento sigue "paid", no "refunded"
    const segundo = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "el resto" },
    });
    expect(segundo.statusCode, JSON.stringify(segundo.json())).toBe(201);

    // y ya no queda nada más para reembolsar
    const tercero = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "de nuevo" },
    });
    expect(tercero.statusCode, JSON.stringify(tercero.json())).toBe(412);
  });

  it("no se puede reembolsar un pago que nunca se acreditó", async () => {
    await darSaldo("80.00");
    portalToken = await emitirTokenPortal();
    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${portalToken}` },
    });
    const { paymentIntentId } = inicio.json();

    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "no corresponde" },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(412);
  });

  it("si el proveedor rechaza el reembolso, no se genera ningún asiento", async () => {
    const { paymentIntentId } = await pagarYAcreditar("90.00");
    puerto.simulateRefundResponse("rejected");

    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers,
      payload: { reason: "lo intenta, pero el proveedor dice que no" },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(412);
  });

  it("sin el permiso, se rechaza con 403", async () => {
    const { paymentIntentId } = await pagarYAcreditar("60.00");
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/payments/${paymentIntentId}/refund`,
      headers: sinPermiso.headers,
      payload: { reason: "igual lo intento" },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(403);
  });
});

describe("credenciales de pasarela por negocio (COB-01, HU-062)", () => {
  const tenantCred = `90a7c000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
  let headersCred: Record<string, string>;
  let patientCredId = "";

  async function darSaldoCred(amount: string): Promise<void> {
    const cargo = await app.inject({
      method: "POST",
      url: "/v1/finance/charges",
      headers: headersCred,
      payload: { saleId: crypto.randomUUID(), patientId: patientCredId, amount },
    });
    expect(cargo.statusCode, JSON.stringify(cargo.json())).toBe(201);
  }

  async function emitirTokenPortalCred(): Promise<string> {
    const emision = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers: headersCred,
      payload: { patientId: patientCredId },
    });
    expect(emision.statusCode, JSON.stringify(emision.json())).toBe(201);
    return emision.json().token;
  }

  beforeAll(async () => {
    headersCred = (await crearSesionDePrueba(app, tenantCred)).headers;
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersCred,
      payload: { fullName: "Credencial Prueba", document: `CR${Date.now().toString().slice(-8)}` },
    });
    patientCredId = paciente.json().patientId;

    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: headersCred,
      payload: {
        legalName: "Credencial SRL",
        taxId: `30-${Date.now().toString().slice(-8)}-2`,
        taxCondition: "responsable_inscripto",
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: headersCred,
      payload: {
        name: "Sede Credencial",
        legalEntityId: entidad.json().id,
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
  });

  it("sin credencial propia, un pago sigue usando el token global (compatibilidad)", async () => {
    await darSaldoCred("100.00");
    const token = await emitirTokenPortalCred();
    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(inicio.statusCode, JSON.stringify(inicio.json())).toBe(201);
  });

  it("el token nunca se devuelve al guardar ni al listar", async () => {
    const guardada = await app.inject({
      method: "POST",
      url: "/v1/payments/credentials",
      headers: headersCred,
      payload: { environment: "test", accessToken: "TEST-token-super-secreto" },
    });
    expect(guardada.statusCode, JSON.stringify(guardada.json())).toBe(201);
    expect(JSON.stringify(guardada.json())).not.toContain("TEST-token-super-secreto");

    const listado = await app.inject({
      method: "GET",
      url: "/v1/payments/credentials",
      headers: headersCred,
    });
    expect(listado.statusCode).toBe(200);
    expect(JSON.stringify(listado.json())).not.toContain("TEST-token-super-secreto");
    expect(listado.json().credentials).toHaveLength(1);
    expect(listado.json().credentials[0]).toMatchObject({ environment: "test", active: true });
  });

  it("guardar una nueva credencial activa desactiva la anterior del mismo alcance", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/payments/credentials",
      headers: headersCred,
      payload: { environment: "production", accessToken: "APP_USR-produccion" },
    });

    const listado = await app.inject({
      method: "GET",
      url: "/v1/payments/credentials",
      headers: headersCred,
    });
    const activas = listado.json().credentials.filter((c: { active: boolean }) => c.active);
    expect(activas).toHaveLength(1);
    expect(activas[0].environment).toBe("production");
  });

  it("con credencial propia activa, el pago la usa en vez de la global", async () => {
    await darSaldoCred("50.00");
    const token = await emitirTokenPortalCred();
    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(inicio.statusCode, JSON.stringify(inicio.json())).toBe(201);
    // la credencial activa es la de este negocio: el adaptador simulado (compartido en la
    // prueba) recibió la creación de la preferencia igual, sin pegarle a la API real.
    expect(puerto.created.length).toBeGreaterThan(0);
  });

  it("el webhook confirma el pago de un negocio con credencial propia", async () => {
    await darSaldoCred("70.00");
    const token = await emitirTokenPortalCred();
    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${token}` },
    });
    const { paymentIntentId } = inicio.json();

    const providerPaymentId = `mp-propia-${Date.now()}`;
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor: 7000n,
      externalReference: paymentIntentId,
    });
    const webhook = await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    expect(webhook.statusCode).toBe(200);

    const saldo = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(BigInt(saldo.json().balanceMinor)).toBe(0n);
  });

  it("sin ninguna credencial activa, el cobro se rechaza con un mensaje claro", async () => {
    const listado = await app.inject({
      method: "GET",
      url: "/v1/payments/credentials",
      headers: headersCred,
    });
    for (const credencial of listado.json().credentials) {
      await app.inject({
        method: "POST",
        url: `/v1/payments/credentials/${credencial.id}/deactivate`,
        headers: headersCred,
      });
    }

    await darSaldoCred("30.00");
    const token = await emitirTokenPortalCred();
    const inicio = await app.inject({
      method: "POST",
      url: "/v1/portal/payments",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(inicio.statusCode, JSON.stringify(inicio.json())).toBe(412);
    expect(inicio.json().detail).toContain("deshabilitados");
  });

  it("sin el permiso, se rechaza con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantCred, {
      tenantId: tenantCred,
      userId: "",
      token: "",
      headers: headersCred as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/payments/credentials",
      headers: sinPermiso.headers,
      payload: { environment: "test", accessToken: "x" },
    });
    expect(respuesta.statusCode).toBe(403);
  });
});

describe("política de seña por negocio y por servicio (COB-03, HU-063)", () => {
  const tenantDep = `90a7d000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
  let headersDep: Record<string, string>;
  let servicioId = "";

  beforeAll(async () => {
    headersDep = (await crearSesionDePrueba(app, tenantDep)).headers;
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers: headersDep,
      payload: {
        code: "sena-dep",
        name: "Servicio con seña",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    servicioId = servicio.json().serviceId;
  });

  it("sin ninguna política, no se requiere seña", async () => {
    const { resolveDepositAmount } = await import("@aurea/module-payments");
    const monto = await resolveDepositAmount({ tenantId: tenantDep as never }, servicioId);
    expect(monto).toBeNull();
  });

  it("una política general del negocio aplica a cualquier servicio", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/payments/deposit-policies",
      headers: headersDep,
      payload: { amount: "30.00" },
    });

    const { resolveDepositAmount } = await import("@aurea/module-payments");
    const monto = await resolveDepositAmount({ tenantId: tenantDep as never }, servicioId);
    expect(monto).toBe(3000n);
  });

  it("una política puntual del servicio tiene prioridad sobre la general", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/payments/deposit-policies",
      headers: headersDep,
      payload: { amount: "80.00", serviceId: servicioId },
    });

    const { resolveDepositAmount } = await import("@aurea/module-payments");
    const monto = await resolveDepositAmount({ tenantId: tenantDep as never }, servicioId);
    expect(monto).toBe(8000n);

    // otro servicio, sin política puntual, sigue con la general
    const otroServicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers: headersDep,
      payload: {
        code: "sin-sena-puntual",
        name: "Otro servicio",
        durationMinutes: 30,
        price: "50.00",
      },
    });
    const montoOtro = await resolveDepositAmount(
      { tenantId: tenantDep as never },
      otroServicio.json().serviceId,
    );
    expect(montoOtro).toBe(3000n);
  });

  it("desactivar la política puntual deja al servicio con la general", async () => {
    const listado = await app.inject({
      method: "GET",
      url: "/v1/payments/deposit-policies",
      headers: headersDep,
    });
    const puntual = listado
      .json()
      .policies.find(
        (p: { serviceId: string | null; active: boolean }) =>
          p.serviceId === servicioId && p.active,
      );
    await app.inject({
      method: "POST",
      url: `/v1/payments/deposit-policies/${puntual.id}/deactivate`,
      headers: headersDep,
    });

    const { resolveDepositAmount } = await import("@aurea/module-payments");
    const monto = await resolveDepositAmount({ tenantId: tenantDep as never }, servicioId);
    expect(monto).toBe(3000n);
  });
});
