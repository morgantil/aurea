/**
 * Pruebas de aceptación del paso 0.5, contra la base local.
 *
 * Usan `inject` de Fastify: ejercitan las rutas reales, con la base real, sin abrir puertos.
 * Necesitan PostgreSQL levantado (`pnpm infra:up` y `pnpm db:migrate`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

// el superadmin se crea en la base de prueba antes de ejercitar las rutas, con contraseña real
// (PLT-12, ADR-014, HU-117): ya no hay token estático, se entra por /v1/platform/auth/login.
const emailOperador = `prueba-${Date.now().toString(36)}@aurea.local`;
const passwordOperador = "Pr#ueba-superadmin-de-aceptacion-2026";
const app = buildServer();
let auth: { authorization: string };
const subdomain = `test-${Date.now().toString(36)}`;

let tenantId = "";

beforeAll(async () => {
  const { withPlatformTx } = await import("@aurea/db");
  const { hashPassword } = await import("@aurea/module-iam");
  await withPlatformTx(async (tx) => {
    await tx.query(
      `INSERT INTO platform.operator (id, email, name, password_hash, active)
       VALUES (gen_random_uuid(), $1, 'Operador de prueba', $2, true)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true`,
      [emailOperador, await hashPassword(passwordOperador)],
    );
  });
  await app.ready();
  const login = await app.inject({
    method: "POST",
    url: "/v1/platform/auth/login",
    payload: { email: emailOperador, password: passwordOperador },
  });
  if (login.statusCode !== 200) {
    throw new Error(`no se pudo iniciar sesión de operador en la prueba: ${login.body}`);
  }
  auth = { authorization: `Bearer ${login.json().token}` };
});

afterAll(async () => {
  // el negocio que creó esta corrida no debe quedar en la base
  if (tenantId) {
    const { withPlatformTx } = await import("@aurea/db");
    await withPlatformTx(async (tx) => {
      await tx.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantId]);
      await tx.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantId]);
      await tx.query("DELETE FROM platform.tenant WHERE id = $1", [tenantId]);
    }).catch(() => undefined);
  }
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("plataforma", () => {
  it("rechaza sin token o con token inválido", async () => {
    const sinToken = await app.inject({ method: "POST", url: "/v1/platform/tenants", payload: {} });
    expect(sinToken.statusCode).toBe(401);

    const malo = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: { authorization: "Bearer otro" },
      payload: {},
    });
    expect(malo.statusCode).toBe(401);
  });

  it("crea un negocio en menos de 10 segundos", async () => {
    const started = Date.now();
    const response = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Clínica Demo",
        subdomain,
        adminEmail: `admin-${subdomain}@aurea.local`,
        adminName: "Administrador de prueba",
      },
    });
    const elapsed = Date.now() - started;

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.host).toBe(`${subdomain}.aurea.app`);
    expect(body.status).toBe("active");
    expect(body.admin.email).toContain("@aurea.local");
    expect(body.admin.temporaryPassword.length).toBeGreaterThan(10);
    expect(elapsed).toBeLessThan(10_000);

    tenantId = body.tenantId;
  });

  it("rechaza un subdominio repetido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Otra",
        subdomain,
        adminEmail: `otro-${subdomain}@aurea.local`,
        adminName: "Otro administrador",
      },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe("CONFLICT");
  });

  it("rechaza un subdominio reservado", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Api",
        subdomain: "api",
        adminEmail: "admin-api@aurea.local",
        adminName: "Administrador de Api",
      },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().detail).toContain("reservado");
  });

  it("rechaza un subdominio inválido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Mal", subdomain: "MAL!" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("lista y devuelve el negocio creado", async () => {
    const list = await app.inject({ method: "GET", url: "/v1/platform/tenants", headers: auth });
    expect(list.statusCode).toBe(200);
    expect(list.json().tenants.some((t: { id: string }) => t.id === tenantId)).toBe(true);

    const one = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}`,
      headers: auth,
    });
    expect(one.statusCode).toBe(200);
    expect(one.json().tenant.host).toBe(`${subdomain}.aurea.app`);
    expect(Array.isArray(one.json().modules)).toBe(true);
  });

  it("activar un módulo sin dependencias falla con código estable", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/modules`,
      headers: auth,
      payload: { module: "scheduling", enabled: true },
    });
    expect(response.statusCode).toBe(412);
    const body = response.json();
    expect(body.code).toBe("PRECONDITION_FAILED");
    expect(body.detail).toContain("dependencias");
  });

  it("activa un módulo cuando las dependencias están", async () => {
    for (const module of ["platform", "iam", "org", "crm", "catalog"]) {
      const response = await app.inject({
        method: "POST",
        url: `/v1/platform/tenants/${tenantId}/modules`,
        headers: auth,
        payload: { module, enabled: true },
      });
      expect(response.statusCode, `activar ${module}`).toBe(200);
    }
    const scheduling = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/modules`,
      headers: auth,
      payload: { module: "scheduling", enabled: true },
    });
    expect(scheduling.statusCode).toBe(200);

    const one = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}`,
      headers: auth,
    });
    expect(one.json().modules).toContain("scheduling");
  });

  it("expone el catálogo de módulos para que el panel arme los toggles (HU-156)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/platform/modules",
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Array.isArray(body.modules)).toBe(true);
    const scheduling = body.modules.find((m: { key: string }) => m.key === "scheduling");
    expect(scheduling.dependsOn).toEqual(["crm", "catalog"]);
  });

  it("rechaza el catálogo de módulos sin token", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/platform/modules" });
    expect(response.statusCode).toBe(401);
  });

  it("un negocio suspendido rechaza solicitudes", async () => {
    const suspendido = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/status`,
      headers: auth,
      payload: { status: "suspended" },
    });
    expect(suspendido.statusCode).toBe(200);

    const resolve = await app.inject({
      method: "GET",
      url: `/v1/tenant/resolve?host=${subdomain}.aurea.app`,
    });
    expect(resolve.statusCode).toBe(403);
    expect(resolve.json().detail).toContain("suspended");
  });

  it("rechaza una transición de estado inválida", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/status`,
      headers: auth,
      payload: { status: "provisioning" },
    });
    expect(response.statusCode).toBe(412);
  });
});

describe("sesión real de superadmin (PLT-12, ADR-014, HU-117)", () => {
  const emailPropio = `sesion-${Date.now().toString(36)}@aurea.local`;
  const password = "Pr#ueba-sesion-de-superadmin-2026";

  it("inicia sesión con contraseña, y la sesión funciona contra una ruta de plataforma", async () => {
    const { withPlatformTx } = await import("@aurea/db");
    const { hashPassword } = await import("@aurea/module-iam");
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.operator (id, email, name, password_hash, active)
         VALUES (gen_random_uuid(), $1, 'Operador de sesión', $2, true)`,
        [emailPropio, await hashPassword(password)],
      );
    });

    const login = await app.inject({
      method: "POST",
      url: "/v1/platform/auth/login",
      payload: { email: emailPropio, password },
    });
    expect(login.statusCode, JSON.stringify(login.json())).toBe(200);
    expect(typeof login.json().token).toBe("string");

    const usando = await app.inject({
      method: "GET",
      url: "/v1/platform/tenants",
      headers: { authorization: `Bearer ${login.json().token}` },
    });
    expect(usando.statusCode, JSON.stringify(usando.json())).toBe(200);
  });

  it("rechaza una contraseña incorrecta, sin decir si el email existe", async () => {
    const mala = await app.inject({
      method: "POST",
      url: "/v1/platform/auth/login",
      payload: { email: emailPropio, password: "lo-que-sea-mal" },
    });
    expect(mala.statusCode).toBe(401);

    const inexistente = await app.inject({
      method: "POST",
      url: "/v1/platform/auth/login",
      payload: { email: "no-existe@aurea.local", password },
    });
    expect(inexistente.statusCode).toBe(401);
    expect(inexistente.json().detail).toBe(mala.json().detail);
  });

  it("una sesión vencida deja de funcionar", async () => {
    const { withPlatformTx } = await import("@aurea/db");
    const { hashToken } = await import("@aurea/module-platform");
    const tokenVencido = `vencido-${Date.now().toString(36)}-${"y".repeat(24)}`;
    await withPlatformTx(async (tx) => {
      const operador = await tx.query("SELECT id FROM platform.operator WHERE email = $1", [
        emailPropio,
      ]);
      await tx.query(
        `INSERT INTO platform.operator_session (operator_id, token_hash, expires_at)
         VALUES ($1, $2, now() - interval '1 minute')`,
        [operador.rows[0].id, hashToken(tokenVencido)],
      );
    });

    const respuesta = await app.inject({
      method: "GET",
      url: "/v1/platform/tenants",
      headers: { authorization: `Bearer ${tokenVencido}` },
    });
    expect(respuesta.statusCode).toBe(401);
  });

  it("el viejo token estático ya no autentica nada (el camino anterior quedó dado de baja)", async () => {
    const { withPlatformTx } = await import("@aurea/db");
    const { hashToken } = await import("@aurea/module-platform");
    const tokenViejo = `viejo-${Date.now().toString(36)}-${"z".repeat(24)}`;
    await withPlatformTx(async (tx) => {
      await tx.query(
        `INSERT INTO platform.operator (id, email, name, token_hash, active)
         VALUES (gen_random_uuid(), $1, 'Operador con token viejo', $2, true)`,
        [`viejo-${Date.now()}@aurea.local`, hashToken(tokenViejo)],
      );
    });

    const respuesta = await app.inject({
      method: "GET",
      url: "/v1/platform/tenants",
      headers: { authorization: `Bearer ${tokenViejo}` },
    });
    expect(respuesta.statusCode).toBe(401);
  });
});

describe("cierre de cuenta con período de gracia y exportación (PLT-11, HU-037)", () => {
  it("pedir el cierre no cierra de una: pasa a closing con una fecha futura", async () => {
    // viene de "suspendido" (la describe anterior deja el tenant así) — suspended -> closing es válido
    const response = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/request-closure`,
      headers: auth,
      payload: { graceDays: 30 },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().status).toBe("closing");
    expect(new Date(response.json().closesAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("el detalle del negocio muestra la fecha de cierre mientras está en closing (HU-158)", async () => {
    const detalle = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}`,
      headers: auth,
    });
    expect(detalle.statusCode).toBe(200);
    expect(detalle.json().tenant.status).toBe("closing");
    expect(detalle.json().tenant.closes_at).not.toBeNull();
    expect(new Date(detalle.json().tenant.closes_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("cancelar el cierre dentro del plazo vuelve a activo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/cancel-closure`,
      headers: auth,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().status).toBe("active");
  });

  it("la exportación trae las tablas de negocio del tenant, en formato abierto", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}/export`,
      headers: auth,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.tenantId).toBe(tenantId);
    expect(cuerpo.tables["iam.app_user"].length).toBeGreaterThan(0);
  });

  it("el cierre no afecta a otro negocio", async () => {
    const otroSubdomain = `otro-${Date.now().toString(36)}`;
    const otro = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Otro negocio",
        subdomain: otroSubdomain,
        adminEmail: `admin-${otroSubdomain}@aurea.local`,
        adminName: "Admin",
      },
    });
    const otroTenantId = otro.json().tenantId;

    await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/request-closure`,
      headers: auth,
      payload: { graceDays: 0 },
    });
    const { finalizeClosures } = await import("@aurea/module-platform");
    await finalizeClosures();

    const propio = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}`,
      headers: auth,
    });
    expect(propio.json().tenant.status).toBe("closed");

    const elOtro = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${otroTenantId}`,
      headers: auth,
    });
    expect(elOtro.json().tenant.status).toBe("active");

    const { withPlatformTx } = await import("@aurea/db");
    await withPlatformTx(async (tx) => {
      await tx.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [otroTenantId]);
      await tx.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [otroTenantId]);
      await tx.query("DELETE FROM platform.tenant WHERE id = $1", [otroTenantId]);
    });
  });

  it("un negocio cerrado no admite reabrirse por cancelar el cierre", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/cancel-closure`,
      headers: auth,
    });
    expect(response.statusCode).toBe(412);
  });
});

describe("el administrador creado desde la consola puede usar el sistema (HU-005.1)", () => {
  let tenantIdPropio = "";

  afterAll(async () => {
    if (!tenantIdPropio) return;
    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });

  it("puede entrar y de verdad operar, no solo loguearse", async () => {
    const sub = `admin-usable-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Admin Usable", subdomain: sub, adminEmail, adminName: "Admin Usable" },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    tenantIdPropio = alta.json().tenantId;
    const temporaryPassword = alta.json().admin.temporaryPassword;

    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantIdPropio },
      payload: { email: adminEmail, password: temporaryPassword },
    });
    expect(login.statusCode, JSON.stringify(login.json())).toBe(200);
    const { userId, token } = login.json();

    // antes de este arreglo, esto daba 403: bootstrapAdmin nunca corría para el alta por consola
    const crear = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: {
        "x-tenant-id": tenantIdPropio,
        "x-user-id": userId,
        authorization: `Bearer ${token}`,
      },
      payload: { fullName: "Paciente de prueba" },
    });
    expect(crear.statusCode, JSON.stringify(crear.json())).toBe(201);

    // seedDefaultRoles también corrió: el rol "recepción" quedó listo para repartir
    const { withTenantTx } = await import("@aurea/db");
    const roles = await withTenantTx({ tenantId: tenantIdPropio as never }, async (tx) =>
      tx.query("SELECT key FROM iam.role WHERE key = 'recepcion'"),
    );
    expect(roles.rowCount).toBe(1);
  });
});

describe("uso y métricas por negocio, por período (PLT-09, HU-090)", () => {
  let tenantIdPropio = "";
  // la bitácora es de solo inserción (no se puede "backdatear" un registro para la prueba, ni
  // debería poderse): se compara una ventana que cubre "ahora" contra una que quedó en el
  // pasado, en vez de fabricar fechas.
  const HOY = new Date().toISOString().slice(0, 10);
  const MANIANA = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const PERIODO_VIEJO = { from: "2000-01-01", to: "2000-01-02" };

  afterAll(async () => {
    if (!tenantIdPropio) return;
    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });

  it("coincide con contar directo logins, envíos y consultas de copiloto del período", async () => {
    const sub = `uso-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Negocio Uso", subdomain: sub, adminEmail, adminName: "Admin Uso" },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    tenantIdPropio = alta.json().tenantId;

    const { withTenantTx } = await import("@aurea/db");
    const { record } = await import("@aurea/module-audit");
    const ctxSinUsuario = { tenantId: tenantIdPropio as never };
    const admin = await withTenantTx(ctxSinUsuario, (tx) =>
      tx.query("SELECT id FROM iam.app_user WHERE email = $1", [adminEmail]),
    );
    const userId = admin.rows[0].id;
    const ctx = { tenantId: tenantIdPropio as never, userId: userId as never };

    // dos logins del mismo usuario cuentan una vez como "activo"
    await withTenantTx(ctx, (tx) =>
      record(tx, ctx, {
        action: "iam.user.logged_in",
        entityType: "iam.user",
        entityId: userId,
        detail: {},
      }),
    );
    await withTenantTx(ctx, (tx) =>
      record(tx, ctx, {
        action: "iam.user.logged_in",
        entityType: "iam.user",
        entityId: userId,
        detail: {},
      }),
    );

    await withTenantTx(ctx, async (tx) => {
      await tx.query(
        `INSERT INTO comms.message (tenant_id, channel, kind, to_address, body)
         VALUES ($1, 'email', 'transactional', 'alguien@demo.test', 'hola'),
                ($1, 'sms', 'transactional', '+5491100000000', 'hola')`,
        [tenantIdPropio],
      );
      const conv = await tx.query(
        `INSERT INTO copilot.conversation (tenant_id, id, user_id)
         VALUES ($1, gen_random_uuid(), $2) RETURNING id`,
        [tenantIdPropio, userId],
      );
      await tx.query(
        `INSERT INTO copilot.message (tenant_id, conversation_id, role, content)
         VALUES ($1, $2, 'user', '¿agenda de hoy?'),
                ($1, $2, 'user', '¿stock bajo?')`,
        [tenantIdPropio, conv.rows[0].id],
      );
    });

    const dentro = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdPropio}/usage?from=${HOY}&to=${MANIANA}`,
      headers: auth,
    });
    expect(dentro.statusCode, JSON.stringify(dentro.json())).toBe(200);
    expect(dentro.json()).toMatchObject({
      activeUsers: 1,
      messagesSent: 2,
      copilotQueries: 2,
    });
    expect(typeof dentro.json().storageMb).toBe("number");

    const fuera = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdPropio}/usage?from=${PERIODO_VIEJO.from}&to=${PERIODO_VIEJO.to}`,
      headers: auth,
    });
    expect(fuera.statusCode).toBe(200);
    expect(fuera.json()).toMatchObject({ activeUsers: 0, messagesSent: 0, copilotQueries: 0 });
  });
});

describe("registro de errores por negocio (PLT-09, ADR-020, HU-116)", () => {
  const HOY = new Date().toISOString().slice(0, 10);

  it("un 5xx queda registrado y cuenta en el reporte de uso; un 4xx esperable no cuenta", async () => {
    const tenantIdPropio = `116a0000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
    const headers = (await crearSesionDePrueba(app, tenantIdPropio)).headers;

    // un branchId que no es un uuid rompe el cast `$3::uuid` dentro de la consulta: una
    // excepción real de la base, no un DomainError — exactamente lo que ADR-020 cuenta como
    // error (5xx), a diferencia del período inválido de más abajo (DomainError, 4xx esperable).
    const quinientos = await app.inject({
      method: "GET",
      url: `/v1/reports/revenue?from=${HOY}&to=${HOY}&branchId=no-es-un-uuid`,
      headers,
    });
    expect(quinientos.statusCode).toBe(500);

    const cuatrocientos = await app.inject({
      method: "GET",
      url: `/v1/reports/revenue?from=${HOY}&to=2000-01-01`,
      headers,
    });
    expect(cuatrocientos.statusCode).toBe(400);

    const reporte = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdPropio}/usage?from=${HOY}&to=${HOY}`,
      headers: auth,
    });
    expect(reporte.statusCode, JSON.stringify(reporte.json())).toBe(200);
    expect(reporte.json().errors).toBe(1);
  });
});

describe("listado de errores de un negocio (PLT-09, HU-159)", () => {
  const tenantIdErrores = `159a0000-1111-4111-8111-${Date.now().toString().slice(-12)}`;

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    // tres filas con timestamps bien separados: el orden de la bitácora depende de ellos, no
    // basta con el orden de inserción si corrieran en el mismo instante.
    for (let i = 0; i < 3; i++) {
      await withTenantTx({ tenantId: tenantIdErrores as never }, async (tx) => {
        await tx.query(
          `INSERT INTO platform.error_log (tenant_id, occurred_at, method, route, status, code, message)
           VALUES ($1, now() - ($2 || ' minutes')::interval, 'GET', $3, 500, 'INTERNAL', $4)`,
          [tenantIdErrores, (2 - i) * 10, `/v1/ruta-${i}`, `fallo número ${i}`],
        );
      });
    }
  });

  it("pagina por cursor, el más reciente primero", async () => {
    const primera = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdErrores}/errors?limit=2`,
      headers: auth,
    });
    expect(primera.statusCode, JSON.stringify(primera.json())).toBe(200);
    const bodyPrimera = primera.json();
    expect(bodyPrimera.rows).toHaveLength(2);
    expect(bodyPrimera.rows[0].route).toBe("/v1/ruta-2");
    expect(bodyPrimera.rows[1].route).toBe("/v1/ruta-1");
    expect(typeof bodyPrimera.nextCursor).toBe("string");

    const segunda = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdErrores}/errors?limit=2&cursor=${bodyPrimera.nextCursor}`,
      headers: auth,
    });
    const bodySegunda = segunda.json();
    expect(bodySegunda.rows).toHaveLength(1);
    expect(bodySegunda.rows[0].route).toBe("/v1/ruta-0");
    expect(bodySegunda.nextCursor).toBeNull();
  });

  it("no mezcla errores de otro negocio", async () => {
    const otroTenant = `159b0000-2222-4222-8222-${Date.now().toString().slice(-12)}`;
    const response = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${otroTenant}/errors`,
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().rows).toHaveLength(0);
  });

  it("rechaza sin token", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdErrores}/errors`,
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("listado de centros con plan y último acceso (HU-005.1)", () => {
  let tenantIdPropio = "";

  afterAll(async () => {
    if (!tenantIdPropio) return;
    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });

  it("devuelve plan, último acceso y el total, paginado", async () => {
    const sub = `listado-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Listado Centro", subdomain: sub, adminEmail, adminName: "Admin Listado" },
    });
    tenantIdPropio = alta.json().tenantId;
    const temporaryPassword = alta.json().admin.temporaryPassword;

    // un plan propio, no "el primero del catálogo": otras corridas dejan planes desactivados
    // que igual aparecen ahí (crear un plan es para siempre, no hay por qué borrarlo).
    const planNuevo = await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: {
        code: `plan-listado-${Date.now().toString(36)}`,
        name: "Plan del listado",
        priceMinor: "999",
        currency: "ARS",
      },
    });
    const planId = planNuevo.json().id;
    const planAsignado = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantIdPropio}/plan`,
      headers: auth,
      payload: { planId },
    });
    expect(planAsignado.statusCode, JSON.stringify(planAsignado.json())).toBe(200);

    await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantIdPropio },
      payload: { email: adminEmail, password: temporaryPassword },
    });

    const lista = await app.inject({
      method: "GET",
      url: "/v1/platform/tenants?limit=5&offset=0&sort=last_access",
      headers: auth,
    });
    expect(lista.statusCode, JSON.stringify(lista.json())).toBe(200);
    expect(typeof lista.json().total).toBe("number");
    expect(lista.json().tenants.length).toBeLessThanOrEqual(5);
    const fila = lista.json().tenants.find((t: { id: string }) => t.id === tenantIdPropio);
    expect(fila, "el tenant recién creado aparece en la primera página").toBeDefined();
    expect(fila.plan_name).toBe("Plan del listado");
    expect(fila.last_access_at).toBeTruthy();
  });

  it("trae el consumo del mes, idéntico al que ve el propio negocio (HU-076)", async () => {
    const sub = `consumo-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Centro Con Consumo",
        subdomain: sub,
        adminEmail,
        adminName: "Admin Consumo",
      },
    });
    const tenantIdConsumo = alta.json().tenantId;
    const temporaryPassword = alta.json().admin.temporaryPassword;

    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantIdConsumo },
      payload: { email: adminEmail, password: temporaryPassword },
    });
    const headersPropios = {
      "x-tenant-id": tenantIdConsumo,
      "x-user-id": login.json().userId,
      authorization: `Bearer ${login.json().token}`,
    };

    const lista = await app.inject({
      method: "GET",
      url: "/v1/platform/tenants?limit=200&sort=created_at",
      headers: auth,
    });
    const fila = lista.json().tenants.find((t: { id: string }) => t.id === tenantIdConsumo);
    expect(fila, "el tenant recién creado aparece en el listado").toBeDefined();
    expect(Array.isArray(fila.usage)).toBe(true);

    const propio = await app.inject({
      method: "GET",
      url: "/v1/billing/usage",
      headers: headersPropios,
    });
    expect(propio.statusCode, JSON.stringify(propio.json())).toBe(200);
    const usagePropio = propio
      .json()
      .usage.map((fila: { metric: string; used: number; limit: number | null }) => ({
        metric: fila.metric,
        used: fila.used,
        limit: fila.limit,
      }));
    expect(fila.usage).toEqual(usagePropio);

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdConsumo]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdConsumo]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdConsumo]);
    }).catch(() => undefined);
  });
});

describe("catálogo de planes (HU-005.5)", () => {
  it("crea un plan con límites, y aparece en el listado con sus módulos", async () => {
    const code = `plan-prueba-${Date.now().toString(36)}`;
    const crear = await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: {
        code,
        name: "Plan de prueba",
        priceMinor: "15000",
        currency: "ARS",
        limits: [{ metric: "seats", value: 3 }],
      },
    });
    expect(crear.statusCode, JSON.stringify(crear.json())).toBe(201);

    const lista = await app.inject({ method: "GET", url: "/v1/platform/plans", headers: auth });
    const plan = lista.json().planes.find((p: { code: string }) => p.code === code);
    expect(plan).toBeDefined();
    expect(plan.active).toBe(true);
    expect(plan.centros).toBe(0);
    expect(plan.limites).toEqual([{ metric: "seats", value: 3 }]);
    expect(Array.isArray(plan.modules)).toBe(true);
  });

  it("rechaza un código repetido y una métrica desconocida", async () => {
    const code = `plan-repetido-${Date.now().toString(36)}`;
    await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: { code, name: "Uno", priceMinor: "1000", currency: "ARS" },
    });
    const repetido = await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: { code, name: "Dos", priceMinor: "2000", currency: "ARS" },
    });
    expect(repetido.statusCode).toBe(409);

    const metricaMala = await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: {
        code: `otro-${Date.now().toString(36)}`,
        name: "Otro",
        priceMinor: "1000",
        currency: "ARS",
        limits: [{ metric: "no-existe", value: 1 }],
      },
    });
    expect(metricaMala.statusCode).toBe(400);
  });

  it("un plan sin centros se puede desactivar; uno en uso, no", async () => {
    const sub = `plan-en-uso-${Date.now().toString(36)}`;
    const code = `plan-uso-${Date.now().toString(36)}`;
    const crear = await app.inject({
      method: "POST",
      url: "/v1/platform/plans",
      headers: auth,
      payload: { code, name: "Plan en uso", priceMinor: "500", currency: "ARS" },
    });
    const planId = crear.json().id;

    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Usa El Plan",
        subdomain: sub,
        adminEmail: `admin-${sub}@aurea.local`,
        adminName: "Admin",
        planId,
      },
    });
    const tenantIdPropio = alta.json().tenantId;

    const bloqueada = await app.inject({
      method: "POST",
      url: `/v1/platform/plans/${planId}/status`,
      headers: auth,
      payload: { active: false },
    });
    expect(bloqueada.statusCode).toBe(412);
    expect(bloqueada.json().detail).toContain("centro");

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);

    const permitida = await app.inject({
      method: "POST",
      url: `/v1/platform/plans/${planId}/status`,
      headers: auth,
      payload: { active: false },
    });
    expect(permitida.statusCode, JSON.stringify(permitida.json())).toBe(200);
  });
});

describe("sesión de soporte (HU-005.4)", () => {
  let tenantIdPropio = "";

  afterAll(async () => {
    if (!tenantIdPropio) return;
    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });

  it("abre, queda auditada, y se puede cerrar antes de vencer", async () => {
    const sub = `soporte-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Con Soporte", subdomain: sub, adminEmail, adminName: "Admin Soporte" },
    });
    tenantIdPropio = alta.json().tenantId;

    const abrir = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantIdPropio}/support-sessions`,
      headers: auth,
      payload: { reason: "no puede cargar un turno", minutes: 30 },
    });
    expect(abrir.statusCode, JSON.stringify(abrir.json())).toBe(201);
    expect(abrir.json().userEmail).toBe(adminEmail);
    const { sessionId } = abrir.json();

    const cerrar = await app.inject({
      method: "DELETE",
      url: `/v1/platform/tenants/${tenantIdPropio}/support-sessions/${sessionId}`,
      headers: auth,
    });
    expect(cerrar.statusCode, JSON.stringify(cerrar.json())).toBe(200);
  });

  it("entrar como el cliente (HU-079): el token funciona de verdad contra la API del negocio", async () => {
    const sub = `impersona-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Impersonado", subdomain: sub, adminEmail, adminName: "Admin Impersonado" },
    });
    const tenantIdImpersonado = alta.json().tenantId;

    const abrir = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantIdImpersonado}/support-sessions`,
      headers: auth,
      payload: { reason: "entrando a ayudar con un problema de facturación", minutes: 30 },
    });
    expect(abrir.statusCode, JSON.stringify(abrir.json())).toBe(201);
    const { token, userId, sessionId } = abrir.json();
    expect(token).toBeTruthy();

    const comoElCliente = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { "x-tenant-id": tenantIdImpersonado, authorization: `Bearer ${token}` },
    });
    expect(comoElCliente.statusCode, JSON.stringify(comoElCliente.json())).toBe(200);
    expect(comoElCliente.json().userId).toBe(userId);

    // el aviso (HU-005.4): el propio administrador puede preguntar si hay una sesión abierta,
    // sin saber de antemano qué operador lo está ayudando — con su propia sesión de negocio
    // (acá, la misma sesión de soporte: mientras dura, el administrador "es" esa sesión)
    const aviso = await app.inject({
      method: "GET",
      url: `/v1/support/sessions/active?userId=${userId}`,
      headers: {
        "x-tenant-id": tenantIdImpersonado,
        "x-user-id": userId,
        authorization: `Bearer ${token}`,
      },
    });
    expect(aviso.statusCode, JSON.stringify(aviso.json())).toBe(200);
    expect(aviso.json().active).toMatchObject({ id: sessionId });

    const cerrar = await app.inject({
      method: "DELETE",
      url: `/v1/platform/tenants/${tenantIdImpersonado}/support-sessions/${sessionId}`,
      headers: auth,
    });
    expect(cerrar.statusCode).toBe(200);

    // cerrar corta el token de inmediato, no espera a que venza solo
    const yaNoFunciona = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { "x-tenant-id": tenantIdImpersonado, authorization: `Bearer ${token}` },
    });
    expect(yaNoFunciona.statusCode).toBe(401);

    // para preguntar después de cerrada la sesión de soporte hace falta una sesión propia: la
    // de impersonación ya está revocada
    const loginPropio = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantIdImpersonado },
      payload: { email: adminEmail, password: alta.json().admin.temporaryPassword },
    });
    const avisoDespues = await app.inject({
      method: "GET",
      url: `/v1/support/sessions/active?userId=${userId}`,
      headers: {
        "x-tenant-id": tenantIdImpersonado,
        "x-user-id": userId,
        authorization: `Bearer ${loginPropio.json().token}`,
      },
    });
    expect(avisoDespues.json().active).toBeNull();

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [
        tenantIdImpersonado,
      ]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [
        tenantIdImpersonado,
      ]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdImpersonado]);
    }).catch(() => undefined);
  });

  it("la sesión vence sola: pasado su tiempo máximo, el token deja de funcionar", async () => {
    const sub = `vence-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Vence Solo", subdomain: sub, adminEmail, adminName: "Admin Vence" },
    });
    const tenantIdVence = alta.json().tenantId;

    const abrir = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantIdVence}/support-sessions`,
      headers: auth,
      payload: { reason: "sesión que se va a dejar vencer en la prueba", minutes: 5 },
    });
    const { token } = abrir.json();

    // en vez de esperar los 5 minutos reales, se adelanta el reloj del vencimiento
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantIdVence as never }, (tx) =>
      tx.query(
        "UPDATE iam.session SET expires_at = now() - interval '1 second' WHERE support_session_id = $1",
        [abrir.json().sessionId],
      ),
    );

    const vencida = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { "x-tenant-id": tenantIdVence, authorization: `Bearer ${token}` },
    });
    expect(vencida.statusCode).toBe(401);

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdVence]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdVence]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdVence]);
    }).catch(() => undefined);
  });

  it("sin ningún usuario activo en el negocio, se rechaza con un mensaje claro", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants/00000000-0000-4000-8000-000000000000/support-sessions",
      headers: auth,
      payload: { reason: "no existe este negocio" },
    });
    expect(respuesta.statusCode).toBe(404);
  });
});

describe("cancelar un alta que falló (HU-005.1)", () => {
  it("borra lo parcial y libera el subdominio para reintentar", async () => {
    const sub = `cancelar-${Date.now().toString(36)}`;
    const { withPlatformTx: tx } = await import("@aurea/db");

    // fuerza un alta fallida insertando directo un tenant 'failed' con la dirección que se va a
    // querer reusar — simular el camino real (una falla interna de provisionTenantComplete) por
    // HTTP no es práctico, pero el estado resultante es exactamente el mismo.
    const tenantIdFallido = await tx(async (q) => {
      const { rows } = await q.query(
        `INSERT INTO platform.tenant (id, name, status) VALUES (gen_random_uuid(), 'A medias', 'failed') RETURNING id`,
      );
      await q.query(
        `INSERT INTO platform.tenant_route (id, tenant_id, host, kind) VALUES (gen_random_uuid(), $1, $2, 'subdomain')`,
        [rows[0].id, `${sub}.aurea.app`],
      );
      return rows[0].id as string;
    });

    const cancelar = await app.inject({
      method: "DELETE",
      url: `/v1/platform/tenants/${tenantIdFallido}`,
      headers: auth,
    });
    expect(cancelar.statusCode, JSON.stringify(cancelar.json())).toBe(200);

    const yaNoExiste = await tx(async (q) =>
      q.query("SELECT 1 FROM platform.tenant WHERE id = $1", [tenantIdFallido]),
    );
    expect(yaNoExiste.rowCount).toBe(0);

    // el subdominio queda libre: un alta nueva con la misma dirección funciona
    const reintentar = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Reintentado",
        subdomain: sub,
        adminEmail: `admin-${sub}@aurea.local`,
        adminName: "Admin Reintentado",
      },
    });
    expect(reintentar.statusCode, JSON.stringify(reintentar.json())).toBe(201);

    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [
        reintentar.json().tenantId,
      ]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [
        reintentar.json().tenantId,
      ]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [reintentar.json().tenantId]);
    }).catch(() => undefined);
  });

  it("no se puede cancelar un negocio que no falló", async () => {
    const sub = `no-cancelable-${Date.now().toString(36)}`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "No Cancelable",
        subdomain: sub,
        adminEmail: `admin-${sub}@aurea.local`,
        adminName: "Admin",
      },
    });
    const tenantIdPropio = alta.json().tenantId;

    const cancelar = await app.inject({
      method: "DELETE",
      url: `/v1/platform/tenants/${tenantIdPropio}`,
      headers: auth,
    });
    expect(cancelar.statusCode).toBe(412);

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });
});

describe("centros en riesgo en el resumen (HU-005.2)", () => {
  it("sin ingreso en 14 días cuenta como riesgo; una factura vencida, también", async () => {
    const { withPlatformTx: tx } = await import("@aurea/db");

    const antes = await app.inject({ method: "GET", url: "/v1/platform/summary", headers: auth });
    const enRiesgoAntes = antes.json().enRiesgo as number;

    const sub = `riesgo-acceso-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Riesgo Acceso", subdomain: sub, adminEmail, adminName: "Admin Riesgo" },
    });
    const tenantId1 = alta.json().tenantId;
    await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId1 },
      payload: { email: adminEmail, password: alta.json().admin.temporaryPassword },
    });
    // el único acceso de este tenant quedó hace 20 días: entra en riesgo por inactividad
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId1 as never }, async (q) =>
      q.query(
        "UPDATE iam.session SET last_seen_at = now() - interval '20 days' WHERE tenant_id = $1",
        [tenantId1],
      ),
    );

    const conUnoEnRiesgo = await app.inject({
      method: "GET",
      url: "/v1/platform/summary",
      headers: auth,
    });
    expect(conUnoEnRiesgo.json().enRiesgo).toBe(enRiesgoAntes + 1);

    const sub2 = `riesgo-factura-${Date.now().toString(36)}`;
    const alta2 = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: {
        name: "Riesgo Factura",
        subdomain: sub2,
        adminEmail: `admin-${sub2}@aurea.local`,
        adminName: "Admin Riesgo Factura",
      },
    });
    const tenantId2 = alta2.json().tenantId;
    // factura emitida cuyo período ya terminó, nunca pagada
    await tx(async (q) =>
      q.query(
        `INSERT INTO platform.invoice (id, tenant_id, number, period_start, period_end, amount_minor, status)
         VALUES (gen_random_uuid(), $1, $2, now() - interval '60 days', now() - interval '30 days', 1000, 'issued')`,
        [tenantId2, `RIESGO-${Date.now()}`],
      ),
    );

    const conDosEnRiesgo = await app.inject({
      method: "GET",
      url: "/v1/platform/summary",
      headers: auth,
    });
    expect(conDosEnRiesgo.json().enRiesgo).toBe(enRiesgoAntes + 2);

    await tx(async (q) => {
      for (const id of [tenantId1, tenantId2]) {
        await q.query("DELETE FROM platform.invoice WHERE tenant_id = $1", [id]);
        await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [id]);
        await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [id]);
        await q.query("DELETE FROM platform.tenant WHERE id = $1", [id]);
      }
    }).catch(() => undefined);
  });
});

describe("prorrateo al cambiar de plan desde la consola (HU-005.3)", () => {
  let tenantIdPropio = "";

  afterAll(async () => {
    if (!tenantIdPropio) return;
    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
    }).catch(() => undefined);
  });

  it("sin suscripción propia, la previsualización lo dice y la asignación es directa", async () => {
    const sub = `sin-suscripcion-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Sin Suscripcion", subdomain: sub, adminEmail, adminName: "Admin" },
    });
    tenantIdPropio = alta.json().tenantId;

    const planes = await app.inject({ method: "GET", url: "/v1/platform/plans", headers: auth });
    const planId = planes.json().planes.find((p: { active: boolean }) => p.active)?.id;

    const previa = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantIdPropio}/plan/preview?planId=${planId}`,
      headers: auth,
    });
    expect(previa.statusCode, JSON.stringify(previa.json())).toBe(200);
    expect(previa.json().hasSubscription).toBe(false);

    const asignado = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantIdPropio}/plan`,
      headers: auth,
      payload: { planId },
    });
    expect(asignado.statusCode, JSON.stringify(asignado.json())).toBe(200);
    expect(asignado.json().prorated).toBeUndefined();
  });

  it("con suscripción propia, la previsualización coincide con lo que de verdad se aplica", async () => {
    const sub = `con-suscripcion-${Date.now().toString(36)}`;
    const adminEmail = `admin-${sub}@aurea.local`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/platform/tenants",
      headers: auth,
      payload: { name: "Con Suscripcion", subdomain: sub, adminEmail, adminName: "Admin" },
    });
    const tenantId = alta.json().tenantId;
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId },
      payload: { email: adminEmail, password: alta.json().admin.temporaryPassword },
    });
    const headersTenant = {
      "x-tenant-id": tenantId,
      "x-user-id": login.json().userId,
      authorization: `Bearer ${login.json().token}`,
    };

    await app.inject({
      method: "POST",
      url: "/v1/billing/subscribe",
      headers: headersTenant,
      payload: { planCode: "esencial", price: "30000.00" },
    });

    const planes = await app.inject({ method: "GET", url: "/v1/platform/plans", headers: auth });
    const nuevoPlan = planes
      .json()
      .planes.find((p: { active: boolean; code: string }) => p.active && p.code !== "esencial");
    expect(
      nuevoPlan,
      "necesita un segundo plan activo con precio distinto en el catálogo",
    ).toBeDefined();

    const previa = await app.inject({
      method: "GET",
      url: `/v1/platform/tenants/${tenantId}/plan/preview?planId=${nuevoPlan.id}`,
      headers: auth,
    });
    expect(previa.statusCode, JSON.stringify(previa.json())).toBe(200);
    expect(previa.json().hasSubscription).toBe(true);
    expect(previa.json().fromPlanCode).toBe("esencial");
    expect(previa.json().prorated.kind).not.toBe("none");

    const asignado = await app.inject({
      method: "POST",
      url: `/v1/platform/tenants/${tenantId}/plan`,
      headers: auth,
      payload: { planId: nuevoPlan.id },
    });
    expect(asignado.statusCode, JSON.stringify(asignado.json())).toBe(200);
    expect(asignado.json().prorated.kind).toBe(previa.json().prorated.kind);
    expect(asignado.json().prorated.amountMinor).toBe(previa.json().prorated.amountMinor);

    const { withTenantTx } = await import("@aurea/db");
    const suscripcion = await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("SELECT plan_code FROM billing.subscription WHERE status = 'active'"),
    );
    expect(suscripcion.rows[0].plan_code).toBe(nuevoPlan.code);

    const { withPlatformTx: tx } = await import("@aurea/db");
    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantId]);
      await q.query("DELETE FROM platform.tenant_module WHERE tenant_id = $1", [tenantId]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantId]);
    }).catch(() => undefined);
  });
});

describe("resolución del negocio por host (PLT-03, HU-144)", () => {
  it("un host con ruta registrada rechaza un x-tenant-id de otro negocio", async () => {
    const { withPlatformTx: tx } = await import("@aurea/db");
    const sufijo = Date.now().toString(36);
    const hostPropio = `plt03-${sufijo}.aurea.test`;

    const { tenantIdPropio, tenantIdAjeno } = await tx(async (q) => {
      const propio = await q.query(
        `INSERT INTO platform.tenant (id, name, status) VALUES (gen_random_uuid(), 'PLT-03 propio', 'active') RETURNING id`,
      );
      const ajeno = await q.query(
        `INSERT INTO platform.tenant (id, name, status) VALUES (gen_random_uuid(), 'PLT-03 ajeno', 'active') RETURNING id`,
      );
      await q.query(
        `INSERT INTO platform.tenant_route (id, tenant_id, host, kind) VALUES (gen_random_uuid(), $1, $2, 'subdomain')`,
        [propio.rows[0].id, hostPropio],
      );
      return {
        tenantIdPropio: propio.rows[0].id as string,
        tenantIdAjeno: ajeno.rows[0].id as string,
      };
    });

    const sesionPropia = await crearSesionDePrueba(app, tenantIdPropio);
    const sesionAjena = await crearSesionDePrueba(app, tenantIdAjeno);

    // mismo host y mismo negocio: pasa
    const correcto = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...sesionPropia.headers, host: hostPropio },
    });
    expect(correcto.statusCode, JSON.stringify(correcto.json())).toBe(200);

    // el host dice "propio", pero el header dice ser otro negocio: se rechaza
    const mentiroso = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...sesionAjena.headers, host: hostPropio },
    });
    expect(mentiroso.statusCode, JSON.stringify(mentiroso.json())).toBe(403);

    // un host sin ninguna ruta registrada no tiene contra qué cruzar: sigue confiando en el header
    const sinRuta = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { ...sesionAjena.headers, host: `sin-ruta-${sufijo}.aurea.test` },
    });
    expect(sinRuta.statusCode, JSON.stringify(sinRuta.json())).toBe(200);

    await tx(async (q) => {
      await q.query("DELETE FROM platform.tenant_route WHERE tenant_id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdPropio]);
      await q.query("DELETE FROM platform.tenant WHERE id = $1", [tenantIdAjeno]);
    }).catch(() => undefined);
  });
});

describe("feature flags desde el panel (PLT-07, HU-157)", () => {
  const claveGlobal = `panel-flag-global-${Date.now().toString(36)}`;
  const claveTenant = `panel-flag-tenant-${Date.now().toString(36)}`;

  afterAll(async () => {
    const { withPlatformTx } = await import("@aurea/db");
    await withPlatformTx(async (tx) => {
      await tx.query("DELETE FROM platform.feature_flag WHERE key = $1 OR key = $2", [
        claveGlobal,
        claveTenant,
      ]);
    }).catch(() => undefined);
  });

  it("crea un flag global y lo lista", async () => {
    const crear = await app.inject({
      method: "POST",
      url: "/v1/platform/flags",
      headers: auth,
      payload: { key: claveGlobal, enabled: true },
    });
    expect(crear.statusCode, JSON.stringify(crear.json())).toBe(200);

    const listar = await app.inject({ method: "GET", url: "/v1/platform/flags", headers: auth });
    expect(listar.statusCode).toBe(200);
    const flags = listar.json().flags as {
      key: string;
      enabled: boolean;
      tenantId: string | null;
    }[];
    const encontrado = flags.find((f) => f.key === claveGlobal);
    expect(encontrado?.enabled).toBe(true);
    expect(encontrado?.tenantId).toBeNull();
  });

  it("crea un flag por negocio, distinto del global del mismo nombre", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/platform/flags",
      headers: auth,
      payload: { key: claveTenant, enabled: false, tenantId },
    });
    const listar = await app.inject({ method: "GET", url: "/v1/platform/flags", headers: auth });
    const flags = listar.json().flags as {
      key: string;
      enabled: boolean;
      tenantId: string | null;
    }[];
    const encontrado = flags.find((f) => f.key === claveTenant && f.tenantId === tenantId);
    expect(encontrado?.enabled).toBe(false);
  });

  it("volver a setear el mismo flag lo actualiza, no crea un duplicado", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/platform/flags",
      headers: auth,
      payload: { key: claveGlobal, enabled: false },
    });
    const listar = await app.inject({ method: "GET", url: "/v1/platform/flags", headers: auth });
    const flags = listar.json().flags as {
      key: string;
      enabled: boolean;
      tenantId: string | null;
    }[];
    const coincidencias = flags.filter((f) => f.key === claveGlobal);
    expect(coincidencias).toHaveLength(1);
    expect(coincidencias[0]?.enabled).toBe(false);
  });

  it("rechaza listar y crear flags sin token", async () => {
    const listar = await app.inject({ method: "GET", url: "/v1/platform/flags" });
    expect(listar.statusCode).toBe(401);
    const crear = await app.inject({
      method: "POST",
      url: "/v1/platform/flags",
      payload: { key: claveGlobal, enabled: true },
    });
    expect(crear.statusCode).toBe(401);
  });
});
