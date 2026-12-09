/**
 * Pruebas de aceptación del paso 0.7, contra la base local.
 *
 * Cubren los criterios del plan: matriz de permisos por rol y sucursal, aislamiento entre
 * sucursales, revocación de sesión, último administrador y bloqueo por fuerza bruta.
 */
import { authenticator } from "otplib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";

process.env.PLATFORM_DEV_TOKEN = "token-de-prueba-1234";

const app = buildServer();
const tenantId = `66666666-6666-4666-8666-${Date.now().toString().slice(-12)}`;
const headers = { "x-tenant-id": tenantId };
const BRANCH_A = "aaaaaaaa-0000-4000-8000-00000000000a";
const BRANCH_B = "bbbbbbbb-0000-4000-8000-00000000000b";

const ADMIN_MAIL = `admin-${Date.now()}@demo.test`;
const RECEPTION_MAIL = `recepcion-${Date.now()}@demo.test`;
const ADMIN_PASSWORD = "una-clave-larga-2026";
const RECEPTION_PASSWORD = "otra-clave-larga-2026";

let adminToken = "";
let adminUserId = "";
let receptionToken = "";
let receptionUserId = "";
let receptionRoleId = "";

async function login(email: string, password: string) {
  return app.inject({
    method: "POST",
    url: "/v1/auth/login",
    headers,
    payload: { email, password },
  });
}

beforeAll(async () => {
  await app.ready();

  // 1. arranque inicial: el primer usuario se crea sin sesión y queda administrador
  const admin = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers,
    payload: { email: ADMIN_MAIL, fullName: "Admin Demo", password: ADMIN_PASSWORD },
  });
  expect(admin.statusCode, JSON.stringify(admin.json())).toBe(201);
  expect(admin.json().bootstrap).toBe(true);
  adminUserId = admin.json().userId;

  const session = await login(ADMIN_MAIL, ADMIN_PASSWORD);
  expect(session.statusCode, JSON.stringify(session.json())).toBe(200);
  adminToken = session.json().token;

  // 2. el administrador crea a la recepcionista
  const reception = await app.inject({
    method: "POST",
    url: "/v1/iam/users",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: { email: RECEPTION_MAIL, fullName: "Recepción Uno", password: RECEPTION_PASSWORD },
  });
  expect(reception.statusCode, JSON.stringify(reception.json())).toBe(201);
  receptionUserId = reception.json().userId;

  // 3. rol de recepción: cerrar caja, solo en la sucursal A
  const role = await app.inject({
    method: "POST",
    url: "/v1/iam/roles",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: {
      key: `recepcion-${Date.now()}`,
      name: "Recepción",
      permissions: [{ permission: "finance.cash.close", scope: "branch" }],
    },
  });
  expect(role.statusCode, JSON.stringify(role.json())).toBe(201);
  receptionRoleId = role.json().roleId;

  await app.inject({
    method: "POST",
    url: "/v1/iam/assignments",
    headers: { ...headers, authorization: `Bearer ${adminToken}` },
    payload: { userId: receptionUserId, roleId: receptionRoleId, branchId: BRANCH_A },
  });

  const receptionSession = await login(RECEPTION_MAIL, RECEPTION_PASSWORD);
  expect(receptionSession.statusCode).toBe(200);
  receptionToken = receptionSession.json().token;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("identidad", () => {
  it("rechaza contraseñas que no cumplen la política", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: "debil@demo.test", fullName: "Débil", password: "corta" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("contraseña");
  });

  it("no enumera usuarios: mismo error para inexistente y clave incorrecta", async () => {
    const inexistente = await login("nadie@demo.test", ADMIN_PASSWORD);
    const malaClave = await login(ADMIN_MAIL, "clave-equivocada-2026");
    expect(inexistente.statusCode).toBe(401);
    expect(malaClave.statusCode).toBe(401);
    expect(inexistente.json().detail).toBe(malaClave.json().detail);
  });

  it("una sesión revocada deja de servir", async () => {
    const session = await login(ADMIN_MAIL, ADMIN_PASSWORD);
    const token = session.json().token;
    const ok = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(ok.statusCode).toBe(200);

    await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });

    const despues = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(despues.statusCode).toBe(401);
  });

  it("bloquea la cuenta tras cinco intentos fallidos", async () => {
    const mail = `bloqueo-${Date.now()}@demo.test`;
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: mail, fullName: "Bloqueo", password: RECEPTION_PASSWORD },
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      await login(mail, "clave-equivocada-2026");
    }
    const bloqueada = await login(mail, RECEPTION_PASSWORD);
    expect(bloqueada.statusCode).toBe(403);
    expect(bloqueada.json().detail).toContain("bloqueada");
  });
});

describe("autorización por alcance", () => {
  it("la recepción puede cerrar caja en su sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/iam/can?permission=finance.cash.close&branchId=${BRANCH_A}`,
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ allowed: true, scope: "branch" });
  });

  it("no puede cerrar caja en otra sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/iam/can?permission=finance.cash.close&branchId=${BRANCH_B}`,
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(response.json().allowed).toBe(false);
    expect(response.json().reason).toContain("otra sucursal");
  });

  it("no puede crear usuarios", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
      payload: { email: "x@demo.test", fullName: "X", password: RECEPTION_PASSWORD },
    });
    expect(response.statusCode).toBe(403);
  });

  it("el administrador puede todo en todo el negocio", async () => {
    for (const permission of ["iam.user.write", "finance.cash.close", "reporting.export"]) {
      const response = await app.inject({
        method: "GET",
        url: `/v1/iam/can?permission=${permission}&branchId=${BRANCH_B}`,
        headers: { ...headers, authorization: `Bearer ${adminToken}` },
      });
      expect(response.json().allowed, permission).toBe(true);
    }
  });

  it("sin sesión no se autoriza nada", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=iam.user.write",
      headers,
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("roles predefinidos", () => {
  async function asignarYLoguear(
    roleKey: string,
    email: string,
    password: string,
    branchId?: string,
  ) {
    const { withTenantTx } = await import("@aurea/db");
    const roleId = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT id FROM iam.role WHERE key = $1", [roleKey]);
      return rows[0]?.id as string;
    });
    expect(roleId, `el rol ${roleKey} debería existir desde el bootstrap`).toBeTruthy();

    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email, fullName: roleKey, password },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const userId = alta.json().userId as string;

    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { userId, roleId, ...(branchId ? { branchId } : {}) },
    });

    const sesion = await login(email, password);
    expect(sesion.statusCode, JSON.stringify(sesion.json())).toBe(200);
    return sesion.json().token as string;
  }

  it("recepción puede atender pacientes y cobrar, no pagar comisiones", async () => {
    const token = await asignarYLoguear(
      "recepcion",
      `recepcion-${Date.now()}@demo.test`,
      "una-clave-de-recepcion-2026",
    );

    const puede = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=crm.patient.write",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(puede.json().allowed).toBe(true);

    const noPuede = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=staff.settlement.pay",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(noPuede.json().allowed).toBe(false);
  });

  it("profesional puede firmar fichas, no cobrar", async () => {
    const token = await asignarYLoguear(
      "profesional",
      `profesional-${Date.now()}@demo.test`,
      "una-clave-de-profesional-2026",
    );

    const puede = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=records.record.sign",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(puede.json().allowed).toBe(true);

    const noPuede = await app.inject({
      method: "GET",
      url: "/v1/iam/can?permission=finance.payment.write",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(noPuede.json().allowed).toBe(false);
  });

  it("recepción puede abrir, ver y cerrar la caja de su sucursal de punta a punta", async () => {
    // alcance "branch": la asignación tiene que llevar la sucursal, no solo el rol
    const token = await asignarYLoguear(
      "recepcion",
      `caja-${Date.now()}@demo.test`,
      "una-clave-de-caja-2026",
      BRANCH_A,
    );
    const tokenAdmin = { ...headers, authorization: `Bearer ${adminToken}` };
    const tokenRecepcion = { ...headers, authorization: `Bearer ${token}` };

    const abierta = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers: tokenRecepcion,
      payload: { branchId: BRANCH_A, opening: "0.00" },
    });
    expect(abierta.statusCode, JSON.stringify(abierta.json())).toBe(201);
    const cashSessionId = abierta.json().cashSessionId as string;

    // ver el resumen de ESA caja (resuelve la sucursal desde la sesión, no desde la URL)
    const resumen = await app.inject({
      method: "GET",
      url: `/v1/finance/cash/${cashSessionId}`,
      headers: tokenRecepcion,
    });
    expect(resumen.statusCode, JSON.stringify(resumen.json())).toBe(200);

    const cierre = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/close`,
      headers: tokenRecepcion,
      payload: { counted: "0.00" },
    });
    expect(cierre.statusCode, JSON.stringify(cierre.json())).toBe(200);

    // en OTRA sucursal, la misma acción se rechaza
    const otra = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers: tokenAdmin,
      payload: { branchId: BRANCH_B, opening: "0.00" },
    });
    const otraSesionId = otra.json().cashSessionId as string;
    const rechazada = await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${otraSesionId}/close`,
      headers: tokenRecepcion,
      payload: { counted: "0.00" },
    });
    expect(rechazada.statusCode).toBe(403);
  });

  it("el admin usa un permiso agregado al catálogo después de su alta, sin que nadie lo reconceda", async () => {
    // reproduce el bug real del 2026-11-30: `bootstrapAdmin` corre una sola vez, al alta del
    // primer usuario, y copia el catálogo de ESE momento a `role_permission`. Un negocio dado de
    // alta antes de agregar un permiso nuevo se quedaba sin poder usarlo para siempre, porque
    // nada lo volvía a conceder. Se simula borrando la fila como si nunca se hubiera insertado.
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `DELETE FROM iam.role_permission
          WHERE tenant_id = $1 AND permission = 'staff.rule.write'
            AND role_id = (SELECT id FROM iam.role WHERE tenant_id = $1 AND key = 'admin')`,
        [tenantId],
      );
    });

    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/staff/rules",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: {
        professionalId: "00000000-0000-4000-8000-000000000000",
        kind: "percent",
        value: 1000,
      },
    });
    // el admin sigue pudiendo: el permiso vive en el catálogo vigente, no en la foto congelada
    expect(respuesta.statusCode).not.toBe(403);
  });
});

describe("baja y desvinculación (HU-031)", () => {
  it("no se puede dar de baja al último administrador", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/iam/users/${adminUserId}/offboard`,
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { reason: "prueba" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
  });

  it("corta la sesión que ya tenía abierta y rechaza un login nuevo", async () => {
    // la recepcionista todavía tiene `receptionToken` de una sesión abierta en el beforeAll
    const antes = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(antes.statusCode).not.toBe(401);

    const baja = await app.inject({
      method: "POST",
      url: `/v1/iam/users/${receptionUserId}/offboard`,
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { reason: "renunció" },
    });
    expect(baja.statusCode, JSON.stringify(baja.json())).toBe(200);
    expect(baja.json().userId).toBe(receptionUserId);

    const conLaMismaSesion = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${receptionToken}` },
    });
    expect(conLaMismaSesion.statusCode).toBe(401);

    const nuevoLogin = await login(RECEPTION_MAIL, RECEPTION_PASSWORD);
    expect(nuevoLogin.statusCode).toBe(403);
  });

  it("darla de baja dos veces no falla", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/iam/users/${receptionUserId}/offboard`,
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { reason: "otra vez" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
  });
});

describe("segundo factor (TOTP, IAM-03/HU-080)", () => {
  const MAIL = `totp-${Date.now()}@demo.test`;
  const PASSWORD = "una-clave-larga-para-totp-2026";
  let token = "";

  beforeAll(async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: MAIL, fullName: "Usuario Totp", password: PASSWORD },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);

    const sesion = await login(MAIL, PASSWORD);
    token = sesion.json().token;
  });

  async function inscribirYConfirmar(): Promise<void> {
    const inscripcion = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/enroll",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(inscripcion.statusCode, JSON.stringify(inscripcion.json())).toBe(200);
    const { secret } = inscripcion.json();

    const confirmacion = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/confirm",
      headers: { ...headers, authorization: `Bearer ${token}` },
      payload: { code: authenticator.generate(secret) },
    });
    expect(confirmacion.statusCode, JSON.stringify(confirmacion.json())).toBe(200);
  }

  it("una vez confirmado, el login exige el código; desactivarlo lo deja de exigir", async () => {
    await inscribirYConfirmar();

    const sinCodigo = await login(MAIL, PASSWORD);
    expect(sinCodigo.statusCode).toBe(412);

    const desactivar = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/disable",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(desactivar.statusCode, JSON.stringify(desactivar.json())).toBe(200);

    const sinCodigoDespues = await login(MAIL, PASSWORD);
    expect(sinCodigoDespues.statusCode, JSON.stringify(sinCodigoDespues.json())).toBe(200);
    token = sinCodigoDespues.json().token;
  });

  it("se puede volver a inscribir y confirmar después de desactivarlo", async () => {
    await inscribirYConfirmar();

    const sinCodigo = await login(MAIL, PASSWORD);
    expect(sinCodigo.statusCode).toBe(412);
  });
});

describe("TOTP obligatorio para roles administrativos, con margen (IAM-03, ADR-015, HU-118)", () => {
  async function crearAdminPropio(): Promise<{
    tenantId: string;
    headers: Record<string, string>;
    token: string;
    userId: string;
  }> {
    const tenantPropio = crypto.randomUUID();
    const headersPropios = { "x-tenant-id": tenantPropio };
    const email = `admin-totp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@demo.test`;
    const password = "una-clave-larga-para-el-margen-2026";

    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: headersPropios,
      payload: { email, fullName: "Admin con margen", password },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);

    const sesion = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: headersPropios,
      payload: { email, password },
    });
    expect(sesion.statusCode, JSON.stringify(sesion.json())).toBe(200);
    // el primer usuario del negocio queda administrador (bootstrap): el login ya avisa que el
    // margen de TOTP está corriendo, sin esperar a que venza.
    expect(sesion.json().totpEnrollmentDue).toBe(true);
    return {
      tenantId: tenantPropio,
      headers: headersPropios,
      token: sesion.json().token,
      userId: alta.json().userId,
    };
  }

  it("dentro del margen, el administrador sigue operando con normalidad", async () => {
    const { headers: headersPropios, token } = await crearAdminPropio();
    const respuesta = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(200);
  });

  it("vencido el margen, cualquier ruta que no sea inscribirse/confirmar queda bloqueada, y se destraba al confirmar", async () => {
    const {
      headers: headersPropios,
      token,
      userId,
      tenantId: tenantPropio,
    } = await crearAdminPropio();

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantPropio as never }, async (tx) => {
      await tx.query(
        "UPDATE iam.app_user SET totp_grace_until = now() - interval '1 minute' WHERE id = $1",
        [userId],
      );
    });

    const bloqueada = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(bloqueada.statusCode, JSON.stringify(bloqueada.json())).toBe(412);

    const inscripcion = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/enroll",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(inscripcion.statusCode, JSON.stringify(inscripcion.json())).toBe(200);

    const confirmacion = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/confirm",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
      payload: { code: authenticator.generate(inscripcion.json().secret) },
    });
    expect(confirmacion.statusCode, JSON.stringify(confirmacion.json())).toBe(200);

    const yaDestrabada = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(yaDestrabada.statusCode, JSON.stringify(yaDestrabada.json())).toBe(200);
  });

  it("vencido el margen, apagar el segundo factor también queda bloqueado (no es una salida válida), pero cerrar sesión sí", async () => {
    const {
      headers: headersPropios,
      token,
      userId,
      tenantId: tenantPropio,
    } = await crearAdminPropio();

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantPropio as never }, async (tx) => {
      await tx.query(
        "UPDATE iam.app_user SET totp_grace_until = now() - interval '1 minute' WHERE id = $1",
        [userId],
      );
    });

    const disable = await app.inject({
      method: "POST",
      url: "/v1/iam/mfa/disable",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(disable.statusCode, JSON.stringify(disable.json())).toBe(412);

    const logout = await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { ...headersPropios, authorization: `Bearer ${token}` },
    });
    expect(logout.statusCode, JSON.stringify(logout.json())).toBe(200);
  });
});

async function tokenDelUltimoEvento(tipo: string, email: string): Promise<string> {
  const { withTenantTx } = await import("@aurea/db");
  return withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    const { rows } = await tx.query(
      "SELECT payload FROM events.outbox_event WHERE type = $1 ORDER BY occurred_at DESC",
      [tipo],
    );
    const fila = rows.find((r: { payload: { email: string } }) => r.payload.email === email);
    if (!fila) throw new Error(`no se encontró un evento "${tipo}" para ${email}`);
    return (fila.payload as { token: string }).token;
  });
}

describe("invitaciones (IAM-08, HU-081)", () => {
  const MAIL = `invitado-${Date.now()}@demo.test`;
  const NUEVA_PASSWORD = "una-clave-larga-para-invitado-2026";

  it("invita a un correo nuevo, que queda 'invited' hasta usar el enlace", async () => {
    const invitacion = await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: MAIL, fullName: "Invitado Uno" },
    });
    expect(invitacion.statusCode, JSON.stringify(invitacion.json())).toBe(201);

    const token = await tokenDelUltimoEvento("iam.user.invited", MAIL);

    const canjeado = await app.inject({
      method: "POST",
      url: "/v1/auth/invite/redeem",
      headers,
      payload: { token, password: NUEVA_PASSWORD },
    });
    expect(canjeado.statusCode, JSON.stringify(canjeado.json())).toBe(200);

    const sesion = await login(MAIL, NUEVA_PASSWORD);
    expect(sesion.statusCode, JSON.stringify(sesion.json())).toBe(200);
  });

  it("un enlace ya usado no permite el alta de nuevo", async () => {
    const token = await tokenDelUltimoEvento("iam.user.invited", MAIL);
    const otraVez = await app.inject({
      method: "POST",
      url: "/v1/auth/invite/redeem",
      headers,
      payload: { token, password: "otra-clave-larga-2026" },
    });
    expect(otraVez.statusCode).toBe(401);
  });

  it("reenviar la invitación invalida la anterior", async () => {
    const correo = `reenvio-${Date.now()}@demo.test`;
    await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: correo, fullName: "Reenviado" },
    });
    const tokenViejo = await tokenDelUltimoEvento("iam.user.invited", correo);

    await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: correo, fullName: "Reenviado" },
    });
    const tokenNuevo = await tokenDelUltimoEvento("iam.user.invited", correo);
    expect(tokenNuevo).not.toBe(tokenViejo);

    const conElViejo = await app.inject({
      method: "POST",
      url: "/v1/auth/invite/redeem",
      headers,
      payload: { token: tokenViejo, password: "una-clave-larga-reenvio-2026" },
    });
    expect(conElViejo.statusCode).toBe(401);

    const conElNuevo = await app.inject({
      method: "POST",
      url: "/v1/auth/invite/redeem",
      headers,
      payload: { token: tokenNuevo, password: "una-clave-larga-reenvio-2026" },
    });
    expect(conElNuevo.statusCode, JSON.stringify(conElNuevo.json())).toBe(200);
  });

  it("invitar a un correo que ya es de un usuario activo se rechaza", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: ADMIN_MAIL, fullName: "Quien sea" },
    });
    expect(respuesta.statusCode).toBe(409);
  });

  it("sin el permiso, no se puede invitar", async () => {
    const correoSinPermiso = `sin-permiso-invitar-${Date.now()}@demo.test`;
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: {
        email: correoSinPermiso,
        fullName: "Sin Permiso",
        password: "una-clave-larga-sin-permiso-2026",
      },
    });
    const sesion = await login(correoSinPermiso, "una-clave-larga-sin-permiso-2026");

    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${sesion.json().token}` },
      payload: { email: `sin-permiso-${Date.now()}@demo.test`, fullName: "Alguien" },
    });
    expect(respuesta.statusCode).toBe(403);
  });
});

describe("recuperación de contraseña (IAM-09, HU-081)", () => {
  const MAIL = `recupera-${Date.now()}@demo.test`;
  const PASSWORD = "una-clave-larga-para-recuperar-2026";
  const NUEVA_PASSWORD = "una-clave-nueva-despues-de-recuperar-2026";

  beforeAll(async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: MAIL, fullName: "Usuario Recupera", password: PASSWORD },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
  });

  it("pedir la recuperación responde igual con un correo que existe y uno que no", async () => {
    const existente = await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/request",
      headers,
      payload: { email: MAIL },
    });
    const inexistente = await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/request",
      headers,
      payload: { email: `no-existe-${Date.now()}@demo.test` },
    });
    expect(existente.statusCode).toBe(inexistente.statusCode);
    expect(existente.json()).toEqual(inexistente.json());
  });

  it("usar el enlace cambia la contraseña, cierra la sesión vieja y el token no se reusa", async () => {
    const sesionVieja = await login(MAIL, PASSWORD);
    const tokenViejo = sesionVieja.json().token;

    await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/request",
      headers,
      payload: { email: MAIL },
    });
    const tokenRecuperacion = await tokenDelUltimoEvento("iam.password_reset.requested", MAIL);

    const canjeado = await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/redeem",
      headers,
      payload: { token: tokenRecuperacion, password: NUEVA_PASSWORD },
    });
    expect(canjeado.statusCode, JSON.stringify(canjeado.json())).toBe(200);

    const conLaViejaContraseña = await login(MAIL, PASSWORD);
    expect(conLaViejaContraseña.statusCode).toBe(401);

    const conLaNueva = await login(MAIL, NUEVA_PASSWORD);
    expect(conLaNueva.statusCode, JSON.stringify(conLaNueva.json())).toBe(200);

    const conLaSesionVieja = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${tokenViejo}` },
    });
    expect(conLaSesionVieja.statusCode).toBe(401);

    const otraVezConElMismoToken = await app.inject({
      method: "POST",
      url: "/v1/auth/password-reset/redeem",
      headers,
      payload: { token: tokenRecuperacion, password: "otra-clave-larga-2026" },
    });
    expect(otraVezConElMismoToken.statusCode).toBe(401);
  });
});

describe("credenciales de servicio (IAM-13, HU-082)", () => {
  async function crear(scope: string[], expiresInMs = 60_000) {
    return app.inject({
      method: "POST",
      url: "/v1/iam/service-credentials",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { name: "integración de prueba", scope, expiresInMs },
    });
  }

  it("con el alcance correcto, reemplaza a una sesión; fuera de alcance, 403", async () => {
    const credencial = await crear(["crm.patient.read"]);
    expect(credencial.statusCode, JSON.stringify(credencial.json())).toBe(201);
    const { token } = credencial.json();

    const dentroDeAlcance = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(dentroDeAlcance.statusCode, JSON.stringify(dentroDeAlcance.json())).toBe(200);

    const fueraDeAlcance = await app.inject({
      method: "POST",
      url: "/v1/iam/invites",
      headers: { ...headers, authorization: `Bearer ${token}` },
      payload: { email: `otro-${Date.now()}@demo.test`, fullName: "Nadie" },
    });
    expect(fueraDeAlcance.statusCode).toBe(403);
  });

  it("revocada, deja de funcionar de inmediato", async () => {
    const credencial = await crear(["crm.patient.read"]);
    const { id, token } = credencial.json();

    const revocacion = await app.inject({
      method: "POST",
      url: `/v1/iam/service-credentials/${id}/revoke`,
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
    });
    expect(revocacion.statusCode).toBe(204);

    const despuesDeRevocar = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(despuesDeRevocar.statusCode).toBe(401);
  });

  it("vencida, se trata igual que revocada", async () => {
    const credencial = await crear(["crm.patient.read"], 1);
    const { token } = credencial.json();
    await new Promise((resolve) => setTimeout(resolve, 20));

    const vencida = await app.inject({
      method: "GET",
      url: "/v1/crm/patients",
      headers: { ...headers, authorization: `Bearer ${token}` },
    });
    expect(vencida.statusCode).toBe(401);
  });

  it("no puede incluir en su alcance el permiso que administra credenciales de servicio", async () => {
    const respuesta = await crear(["crm.patient.read", "iam.service_credential.write"]);
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(400);
  });

  it("la lista nunca devuelve el token, solo lo que se puede ver después de crearla", async () => {
    const credencial = await crear(["crm.patient.read"]);
    const { id } = credencial.json();

    const listado = await app.inject({
      method: "GET",
      url: "/v1/iam/service-credentials",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
    });
    expect(listado.statusCode, JSON.stringify(listado.json())).toBe(200);
    const fila = listado.json().find((c: { id: string }) => c.id === id);
    expect(fila).toBeDefined();
    expect(fila.token).toBeUndefined();
    expect(fila.scope).toEqual(["crm.patient.read"]);
  });

  it("sin el permiso de administrar credenciales, no se puede crear una", async () => {
    const correo = `sin-permiso-servicio-${Date.now()}@demo.test`;
    const password = "una-clave-larga-sin-permiso-2026";
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: correo, fullName: "Sin Permiso", password },
    });
    const sesion = await login(correo, password);
    const tokenSinPermiso = sesion.json().token;

    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/iam/service-credentials",
      headers: { ...headers, authorization: `Bearer ${tokenSinPermiso}` },
      payload: { name: "no debería poder", scope: ["crm.patient.read"], expiresInMs: 60_000 },
    });
    expect(respuesta.statusCode).toBe(403);
  });
});

describe("aprobaciones para acciones sensibles (IAM-11, HU-083)", () => {
  let aprobadorToken = "";

  beforeAll(async () => {
    const correo = `aprobador-${Date.now()}@demo.test`;
    const password = "una-clave-larga-para-aprobador-2026";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: correo, fullName: "Aprobador Uno", password },
    });
    const userId = alta.json().userId;

    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: {
        key: `aprobador-${Date.now()}`,
        name: "Aprobador",
        permissions: [{ permission: "iam.approval.decide", scope: "tenant" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { userId, roleId: rol.json().roleId },
    });

    const sesion = await login(correo, password);
    aprobadorToken = sesion.json().token;
  });

  async function pedir(reason = "necesito anular este cobro") {
    return app.inject({
      method: "POST",
      url: "/v1/iam/approvals",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { actionType: "finance.payment.reverse", payload: { paymentId: "pay-1" }, reason },
    });
  }

  it("queda pendiente, y una acción no puede consumirla todavía", async () => {
    const solicitud = await pedir();
    expect(solicitud.statusCode, JSON.stringify(solicitud.json())).toBe(201);
    const { id } = solicitud.json();

    const { consumeApproval } = await import("@aurea/module-iam");
    await expect(
      consumeApproval(
        { tenantId: tenantId as never },
        { id, actionType: "finance.payment.reverse" },
      ),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("aprobada por otro usuario, se puede consumir una sola vez", async () => {
    const solicitud = await pedir();
    const { id } = solicitud.json();

    const decision = await app.inject({
      method: "POST",
      url: `/v1/iam/approvals/${id}/decide`,
      headers: { ...headers, authorization: `Bearer ${aprobadorToken}` },
      payload: { decision: "approved" },
    });
    expect(decision.statusCode).toBe(204);

    const { consumeApproval } = await import("@aurea/module-iam");
    await expect(
      consumeApproval(
        { tenantId: tenantId as never },
        { id, actionType: "finance.payment.reverse" },
      ),
    ).resolves.toBeUndefined();

    await expect(
      consumeApproval(
        { tenantId: tenantId as never },
        { id, actionType: "finance.payment.reverse" },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rechazada, nunca se puede consumir", async () => {
    const solicitud = await pedir();
    const { id } = solicitud.json();

    await app.inject({
      method: "POST",
      url: `/v1/iam/approvals/${id}/decide`,
      headers: { ...headers, authorization: `Bearer ${aprobadorToken}` },
      payload: { decision: "rejected" },
    });

    const { consumeApproval } = await import("@aurea/module-iam");
    await expect(
      consumeApproval(
        { tenantId: tenantId as never },
        { id, actionType: "finance.payment.reverse" },
      ),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("quien pide no puede decidir su propio pedido", async () => {
    const solicitud = await pedir();
    const { id } = solicitud.json();

    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/iam/approvals/${id}/decide`,
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { decision: "approved" },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it("sin el permiso de decidir, no se puede aprobar ni rechazar, ni listar", async () => {
    const solicitud = await pedir();
    const { id } = solicitud.json();

    const correo = `sin-permiso-aprobacion-${Date.now()}@demo.test`;
    const password = "una-clave-larga-sin-permiso-aprobacion-2026";
    await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers: { ...headers, authorization: `Bearer ${adminToken}` },
      payload: { email: correo, fullName: "Sin Permiso", password },
    });
    const sesion = await login(correo, password);
    const tokenSinPermiso = sesion.json().token;

    const decidir = await app.inject({
      method: "POST",
      url: `/v1/iam/approvals/${id}/decide`,
      headers: { ...headers, authorization: `Bearer ${tokenSinPermiso}` },
      payload: { decision: "approved" },
    });
    expect(decidir.statusCode).toBe(403);

    const sinListar = await app.inject({
      method: "GET",
      url: "/v1/iam/approvals",
      headers: { ...headers, authorization: `Bearer ${tokenSinPermiso}` },
    });
    expect(sinListar.statusCode).toBe(403);

    const listar = await app.inject({
      method: "GET",
      url: "/v1/iam/approvals",
      headers: { ...headers, authorization: `Bearer ${aprobadorToken}` },
    });
    expect(listar.statusCode, JSON.stringify(listar.json())).toBe(200);
    expect(Array.isArray(listar.json())).toBe(true);
  });
});
