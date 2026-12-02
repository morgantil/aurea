/**
 * Pruebas de aceptación del paso 0.5, contra la base local.
 *
 * Usan `inject` de Fastify: ejercitan las rutas reales, con la base real, sin abrir puertos.
 * Necesitan PostgreSQL levantado (`pnpm infra:up` y `pnpm db:migrate`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";

// el superadmin se crea en la base de prueba antes de ejercitar las rutas: ya no hay token global
const tokenOperador = `prueba-${Date.now().toString(36)}-${"x".repeat(24)}`;
const app = buildServer();
const auth = { authorization: `Bearer ${tokenOperador}` };
const subdomain = `test-${Date.now().toString(36)}`;

let tenantId = "";

beforeAll(async () => {
  const { withPlatformTx } = await import("@aurea/db");
  const { hashToken } = await import("@aurea/module-platform");
  await withPlatformTx(async (tx) => {
    await tx.query(
      `INSERT INTO platform.operator (id, email, name, token_hash, active)
       VALUES (gen_random_uuid(), $1, 'Operador de prueba', $2, true)
       ON CONFLICT (email) DO UPDATE SET token_hash = EXCLUDED.token_hash, active = true`,
      [`prueba-${Date.now()}@aurea.local`, hashToken(tokenOperador)],
    );
  });
  await app.ready();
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
