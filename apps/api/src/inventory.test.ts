/**
 * Pruebas de aceptación de inventario: movimientos, mínimo, ajuste y consumo por turno.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `1a7e0000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
const PROFESSIONAL = "1a7e0000-3333-4333-8333-1a7e00001a7e";

let productId = "";
let serviceId = "";
let patientId = "";
let appointmentId = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const producto = await app.inject({
    method: "POST",
    url: "/v1/inventory/products",
    headers,
    payload: {
      code: "crema-hidratante",
      name: "Crema hidratante",
      unit: "ml",
      cost: "10.00",
      price: "25.00",
      minStock: 5,
    },
  });
  productId = producto.json().productId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "limpieza-inv", name: "Limpieza", durationMinutes: 60, price: "400.00" },
  });
  serviceId = servicio.json().serviceId;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Inventario Prueba", document: `I${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("inventario", () => {
  it("crea el producto con código inválido rechazado", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: "MAL", name: "X" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("ingresa stock y lo refleja en el saldo", async () => {
    const entrada = await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: BRANCH, productId, kind: "in", quantity: 20, reason: "compra" },
    });
    expect(entrada.statusCode, JSON.stringify(entrada.json())).toBe(201);
    expect(entrada.json().quantity).toBe("20.000");
  });

  it("no deja el stock negativo", async () => {
    const salida = await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: BRANCH, productId, kind: "out", quantity: 25 },
    });
    expect(salida.statusCode).toBe(412);
    expect(salida.json().detail).toContain("negativo");
  });

  it("el stock informa valor a costo y aviso de mínimo", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const fila = (
      response.json().stock as {
        productId: string;
        quantity: string;
        valueMinor: string;
        lowStock: boolean;
      }[]
    ).find((s) => s.productId === productId);
    expect(fila?.quantity).toBe("20.000");
    expect(fila?.valueMinor).toBe("20000");
    expect(fila?.lowStock).toBe(false);
  });

  it("el ajuste por conteo deja el saldo en lo contado y exige motivo", async () => {
    const sinMotivo = await app.inject({
      method: "POST",
      url: "/v1/inventory/adjust",
      headers,
      payload: { branchId: BRANCH, productId, counted: 12 },
    });
    expect(sinMotivo.statusCode).toBe(400);

    const conMotivo = await app.inject({
      method: "POST",
      url: "/v1/inventory/adjust",
      headers,
      payload: { branchId: BRANCH, productId, counted: 12, reason: "se rompió un frasco" },
    });
    expect(conMotivo.statusCode).toBe(200);
    expect(conMotivo.json().quantity).toBe("12.000");
    expect(conMotivo.json().adjusted).toBe(true);
  });

  it("el consumo del tratamiento descuenta del stock", async () => {
    const configurado = await app.inject({
      method: "POST",
      url: `/v1/inventory/services/${serviceId}/consumption`,
      headers,
      payload: { productId, quantity: 2 },
    });
    expect(configurado.statusCode).toBe(201);

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T16:00:00.000Z`,
        durationMinutes: 60,
      },
    });
    appointmentId = turno.json().appointmentId;

    // el profesional debe existir
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1,$2,$3,'Dra. Inventario') ON CONFLICT DO NOTHING`,
        [tenantId, PROFESSIONAL, BRANCH],
      );
    });

    const consumo = await app.inject({
      method: "POST",
      url: `/v1/inventory/appointments/${appointmentId}/consume`,
      headers,
    });
    expect(consumo.statusCode, JSON.stringify(consumo.json())).toBe(200);

    const stock = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const fila = (stock.json().stock as { productId: string; quantity: string }[]).find(
      (s) => s.productId === productId,
    );
    expect(fila?.quantity).toBe("10.000");
  });

  // HU-055: el trabajador puede disparar el mismo consumo que la ruta manual al marcar
  // "attended" — pedirlo dos veces para el mismo turno no puede descontar el doble.
  it("pedir el consumo dos veces para el mismo turno no descuenta el doble", async () => {
    const segundaVez = await app.inject({
      method: "POST",
      url: `/v1/inventory/appointments/${appointmentId}/consume`,
      headers,
    });
    expect(segundaVez.statusCode, JSON.stringify(segundaVez.json())).toBe(200);
    expect(segundaVez.json().alreadyConsumed).toBe(true);

    const stock = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const fila = (stock.json().stock as { productId: string; quantity: string }[]).find(
      (s) => s.productId === productId,
    );
    expect(fila?.quantity).toBe("10.000");
  });

  it("los movimientos quedan registrados con su motivo", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/inventory/products/${productId}/movements`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const tipos = (response.json().movements as { kind: string }[]).map((m) => m.kind);
    expect(tipos).toContain("in");
    expect(tipos).toContain("out");
  });
});

describe("lotes y vencimientos (INV-05)", () => {
  function fecha(diasDesdeHoy: number): string {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + diasDesdeHoy);
    return d.toISOString().slice(0, 10);
  }

  it("recibe un lote con vencimiento y sube el stock general del insumo", async () => {
    const antes = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const saldoAntes = Number(
      (antes.json().stock as { productId: string; quantity: string }[]).find(
        (s) => s.productId === productId,
      )?.quantity ?? "0",
    );

    const lote = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: BRANCH,
        productId,
        code: `LOTE-${Date.now()}`,
        quantity: 5,
        expiresAt: fecha(90),
        noticeDays: 10,
      },
    });
    expect(lote.statusCode, JSON.stringify(lote.json())).toBe(201);
    const lotId = lote.json().lotId;

    const despues = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const saldoDespues = Number(
      (despues.json().stock as { productId: string; quantity: string }[]).find(
        (s) => s.productId === productId,
      )?.quantity ?? "0",
    );
    expect(saldoDespues).toBe(saldoAntes + 5);

    const lotes = await app.inject({
      method: "GET",
      url: `/v1/inventory/products/${productId}/lots?branchId=${BRANCH}`,
      headers,
    });
    const fila = (
      lotes.json().lots as { lotId: string; remainingQty: string; status: string }[]
    ).find((l) => l.lotId === lotId);
    expect(fila).toMatchObject({ remainingQty: "5.000", status: "vigente" });
  });

  it("un lote que vence dentro de su propio aviso aparece como 'por_vencer'", async () => {
    const lote = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: BRANCH,
        productId,
        code: `AVISO-${Date.now()}`,
        quantity: 1,
        expiresAt: fecha(3),
        noticeDays: 10,
      },
    });
    const lotId = lote.json().lotId;

    const lotes = await app.inject({
      method: "GET",
      url: `/v1/inventory/products/${productId}/lots?branchId=${BRANCH}`,
      headers,
    });
    const fila = (lotes.json().lots as { lotId: string; status: string }[]).find(
      (l) => l.lotId === lotId,
    );
    expect(fila?.status).toBe("por_vencer");
  });

  it("un lote vencido no se puede consumir sin autorización explícita", async () => {
    const lote = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: BRANCH,
        productId,
        code: `VENCIDO-${Date.now()}`,
        quantity: 2,
        expiresAt: fecha(-1),
      },
    });
    const lotId = lote.json().lotId;

    const sinAutorizar = await app.inject({
      method: "POST",
      url: `/v1/inventory/lots/${lotId}/consume`,
      headers,
      payload: { quantity: 1 },
    });
    expect(sinAutorizar.statusCode, JSON.stringify(sinAutorizar.json())).toBe(412);

    const sinMotivo = await app.inject({
      method: "POST",
      url: `/v1/inventory/lots/${lotId}/consume`,
      headers,
      payload: { quantity: 1, allowExpired: true },
    });
    expect(sinMotivo.statusCode, JSON.stringify(sinMotivo.json())).toBe(400);

    const antes = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const saldoAntes = Number(
      (antes.json().stock as { productId: string; quantity: string }[]).find(
        (s) => s.productId === productId,
      )?.quantity ?? "0",
    );

    const autorizado = await app.inject({
      method: "POST",
      url: `/v1/inventory/lots/${lotId}/consume`,
      headers,
      payload: { quantity: 1, allowExpired: true, expiredReason: "autorizado por la directora" },
    });
    expect(autorizado.statusCode, JSON.stringify(autorizado.json())).toBe(200);
    expect(autorizado.json().wasExpired).toBe(true);

    const despues = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock?branchId=${BRANCH}`,
      headers,
    });
    const saldoDespues = Number(
      (despues.json().stock as { productId: string; quantity: string }[]).find(
        (s) => s.productId === productId,
      )?.quantity ?? "0",
    );
    expect(saldoDespues).toBe(saldoAntes - 1);

    const movimientos = await app.inject({
      method: "GET",
      url: `/v1/inventory/products/${productId}/movements`,
      headers,
    });
    const movimiento = (
      movimientos.json().movements as { reason: string; reference: string }[]
    ).find((m) => m.reference === lotId);
    expect(movimiento?.reason).toContain("autorizado por la directora");
  });

  it("allowExpired exige el permiso sensible, aparte del permiso base de movimiento", async () => {
    const lote = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: BRANCH,
        productId,
        code: `PERMISO-${Date.now()}`,
        quantity: 1,
        expiresAt: fecha(-1),
      },
    });
    const lotId = lote.json().lotId;

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinOverride = await crearUsuarioSinPermisos(app, tenantId, {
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
        key: `inventario-sin-override-${Date.now()}`,
        name: "Inventario sin excepción",
        permissions: [{ permission: "inventory.movement.write", scope: "tenant" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: sinOverride.userId, roleId: rol.json().roleId },
    });

    const rechazado = await app.inject({
      method: "POST",
      url: `/v1/inventory/lots/${lotId}/consume`,
      headers: sinOverride.headers,
      payload: { quantity: 1, allowExpired: true, expiredReason: "sin permiso de todos modos" },
    });
    expect(rechazado.statusCode).toBe(403);
  });

  it("un lote sin saldo suficiente no se puede consumir", async () => {
    const lote = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: BRANCH,
        productId,
        code: `CORTO-${Date.now()}`,
        quantity: 1,
        expiresAt: fecha(90),
      },
    });
    const lotId = lote.json().lotId;

    const response = await app.inject({
      method: "POST",
      url: `/v1/inventory/lots/${lotId}/consume`,
      headers,
      payload: { quantity: 2 },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
  });
});

describe("categoría y disponibilidad por sucursal de un producto (CAT-02)", () => {
  let productId = "";
  let categoryId = "";

  beforeAll(async () => {
    const categoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Cat-${Date.now()}` },
    });
    categoryId = categoria.json().categoryId;

    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `con-categoria-${Date.now()}`, name: "Crema con categoría", categoryId },
    });
    productId = producto.json().productId;
  });

  it("un producto creado con categoría aparece con ella en el listado", async () => {
    const listado = await app.inject({
      method: "GET",
      url: "/v1/inventory/products",
      headers,
    });
    const fila = (listado.json().products as { id: string; category_id: string }[]).find(
      (p) => p.id === productId,
    );
    expect(fila?.category_id).toBe(categoryId);
  });

  it("sin declarar sucursales, el producto aparece en cualquiera", async () => {
    const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";
    const response = await app.inject({
      method: "GET",
      url: `/v1/inventory/products?branchId=${SUCURSAL}`,
      headers,
    });
    expect((response.json().products as { id: string }[]).some((p) => p.id === productId)).toBe(
      true,
    );
  });

  it("al declarar una sucursal, solo aparece ahí y no en otra", async () => {
    const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";
    const otraSucursal = "bbbbbbbb-0000-4000-8000-00000000000b";

    const habilitar = await app.inject({
      method: "POST",
      url: `/v1/inventory/products/${productId}/branches`,
      headers,
      payload: { branchId: SUCURSAL },
    });
    expect(habilitar.statusCode, JSON.stringify(habilitar.json())).toBe(201);

    const enSucursal = await app.inject({
      method: "GET",
      url: `/v1/inventory/products?branchId=${SUCURSAL}`,
      headers,
    });
    expect((enSucursal.json().products as { id: string }[]).some((p) => p.id === productId)).toBe(
      true,
    );

    const enOtra = await app.inject({
      method: "GET",
      url: `/v1/inventory/products?branchId=${otraSucursal}`,
      headers,
    });
    expect((enOtra.json().products as { id: string }[]).some((p) => p.id === productId)).toBe(
      false,
    );

    const listado = await app.inject({
      method: "GET",
      url: `/v1/inventory/products/${productId}/branches`,
      headers,
    });
    expect(listado.json().branchIds).toEqual([SUCURSAL]);

    const quitar = await app.inject({
      method: "DELETE",
      url: `/v1/inventory/products/${productId}/branches/${SUCURSAL}`,
      headers,
    });
    expect(quitar.statusCode).toBe(204);

    const denuevo = await app.inject({
      method: "GET",
      url: `/v1/inventory/products?branchId=${otraSucursal}`,
      headers,
    });
    expect((denuevo.json().products as { id: string }[]).some((p) => p.id === productId)).toBe(
      true,
    );
  });
});

describe("proveedor, conservación y bloqueo al estar inactivo (INV-01)", () => {
  it("se crea con proveedor habitual y condiciones de conservación, y aparece así en el listado", async () => {
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: {
        code: `con-proveedor-${Date.now()}`,
        name: "Insumo con proveedor",
        supplier: "Droguería del Sur",
        storageConditions: "Refrigerado entre 2 y 8 °C",
      },
    });
    expect(producto.statusCode, JSON.stringify(producto.json())).toBe(201);
    const productId = producto.json().productId;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/inventory/products",
      headers,
    });
    const fila = (
      listado.json().products as {
        id: string;
        supplier: string;
        storage_conditions: string;
      }[]
    ).find((p) => p.id === productId);
    expect(fila).toMatchObject({
      supplier: "Droguería del Sur",
      storage_conditions: "Refrigerado entre 2 y 8 °C",
    });
  });

  it("un insumo inactivo no se puede comprar ni consumir, pero sí ajustar", async () => {
    const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `inactivo-${Date.now()}`, name: "Insumo a desactivar" },
    });
    const productId = producto.json().productId;

    const desactivar = await app.inject({
      method: "POST",
      url: `/v1/inventory/products/${productId}/deactivate`,
      headers,
    });
    expect(desactivar.statusCode, JSON.stringify(desactivar.json())).toBe(200);
    expect(desactivar.json().active).toBe(false);

    const comprar = await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: SUCURSAL, productId, kind: "in", quantity: 10, reason: "compra" },
    });
    expect(comprar.statusCode, JSON.stringify(comprar.json())).toBe(412);

    const consumir = await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: SUCURSAL, productId, kind: "out", quantity: 1, reason: "consumo" },
    });
    expect(consumir.statusCode, JSON.stringify(consumir.json())).toBe(412);

    // un ajuste por conteo sigue permitido: no es "consumir" ni "comprar"
    const ajustar = await app.inject({
      method: "POST",
      url: "/v1/inventory/adjust",
      headers,
      payload: { branchId: SUCURSAL, productId, counted: 5, reason: "conteo físico" },
    });
    expect(ajustar.statusCode, JSON.stringify(ajustar.json())).toBe(200);

    const reactivar = await app.inject({
      method: "POST",
      url: `/v1/inventory/products/${productId}/activate`,
      headers,
    });
    expect(reactivar.json().active).toBe(true);

    const compraOk = await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: SUCURSAL, productId, kind: "in", quantity: 10, reason: "compra" },
    });
    expect(compraOk.statusCode, JSON.stringify(compraOk.json())).toBe(201);
  });

  // hallazgo de un repaso posterior a esta misma historia: el bloqueo de moveInTx no puede
  // interrumpir el consumo automático al atender (HU-055) — tiene el mismo contrato que el stock
  // insuficiente, informa y sigue, nunca bloquea la atención del paciente por esto.
  it("un insumo inactivo en el consumo de un tratamiento se informa como faltante, no interrumpe la atención", async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1,$2,$3,'Dra. Inventario Inactivo') ON CONFLICT DO NOTHING`,
        [tenantId, PROFESSIONAL, BRANCH],
      );
    });

    const insumoInactivo = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `consumo-inactivo-${Date.now()}`, name: "Insumo que se desactiva" },
    });
    const insumoInactivoId = insumoInactivo.json().productId;
    await app.inject({
      method: "POST",
      url: `/v1/inventory/products/${insumoInactivoId}/deactivate`,
      headers,
    });

    const otroServicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `consumo-inactivo-servicio-${Date.now()}`,
        name: "Tratamiento con insumo inactivo",
        durationMinutes: 30,
      },
    });
    const otroServicioId = otroServicio.json().serviceId;
    await app.inject({
      method: "POST",
      url: `/v1/inventory/services/${otroServicioId}/consumption`,
      headers,
      payload: { productId: insumoInactivoId, quantity: 1 },
    });

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: otroServicioId,
        professionalId: PROFESSIONAL,
        startsAt: `${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}T16:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    const otroAppointmentId = turno.json().appointmentId;

    const consumo = await app.inject({
      method: "POST",
      url: `/v1/inventory/appointments/${otroAppointmentId}/consume`,
      headers,
    });
    expect(consumo.statusCode, JSON.stringify(consumo.json())).toBe(200);
    expect(consumo.json().applied).toEqual([]);
    expect(consumo.json().missing).toMatchObject([
      { productId: insumoInactivoId, reason: "el insumo está inactivo" },
    ]);
  });
});

describe("actualización masiva de precios de productos (CAT-06)", () => {
  it("la vista previa calcula el monto nuevo sin escribir nada", async () => {
    const categoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Bulk-producto-${Date.now()}` },
    });
    const categoryId = categoria.json().categoryId;

    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: {
        code: `bulk-producto-${Date.now()}`,
        name: "Producto masivo",
        unit: "unit",
        cost: "5.00",
        price: "1000.00",
        categoryId,
      },
    });
    const idProducto = producto.json().productId;

    const vista = await app.inject({
      method: "POST",
      url: "/v1/inventory/price-updates/preview",
      headers,
      payload: {
        categoryId,
        adjustment: { kind: "percent", value: 10 },
        rounding: "none",
      },
    });
    expect(vista.statusCode, JSON.stringify(vista.json())).toBe(200);
    const fila = vista.json().rows.find((r: { productId: string }) => r.productId === idProducto);
    expect(fila).toMatchObject({ currentAmountMinor: "100000", newAmountMinor: "110000" });

    const listado = await app.inject({
      method: "GET",
      url: "/v1/inventory/products",
      headers,
    });
    const sinCambios = listado.json().products.find((p: { id: string }) => p.id === idProducto);
    expect(sinCambios.priceMinor).toBe("100000");
  });

  it("aplicar actualiza el precio de venta directo, filtrado por categoría", async () => {
    const categoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Bulk-producto-apply-${Date.now()}` },
    });
    const categoryId = categoria.json().categoryId;

    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: {
        code: `bulk-producto-apply-${Date.now()}`,
        name: "Producto a ajustar",
        unit: "unit",
        cost: "5.00",
        price: "1000.00",
        categoryId,
      },
    });
    const idProducto = producto.json().productId;

    const otraCategoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Fuera-producto-${Date.now()}` },
    });
    const productoFuera = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: {
        code: `fuera-producto-${Date.now()}`,
        name: "Producto fuera del filtro",
        unit: "unit",
        cost: "2.00",
        price: "500.00",
        categoryId: otraCategoria.json().categoryId,
      },
    });
    const idProductoFuera = productoFuera.json().productId;

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/inventory/price-updates/apply",
      headers,
      payload: {
        categoryId,
        adjustment: { kind: "fixed", amount: "100.00" },
        rounding: "none",
      },
    });
    expect(aplicar.statusCode, JSON.stringify(aplicar.json())).toBe(200);
    expect(aplicar.json().updated).toBeGreaterThanOrEqual(1);

    const listado = await app.inject({
      method: "GET",
      url: "/v1/inventory/products",
      headers,
    });
    const ajustado = listado.json().products.find((p: { id: string }) => p.id === idProducto);
    expect(ajustado.priceMinor).toBe("110000");

    const noAjustado = listado
      .json()
      .products.find((p: { id: string }) => p.id === idProductoFuera);
    expect(noAjustado.priceMinor).toBe("50000");
  });

  it("rechaza un ajuste sin tipo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/inventory/price-updates/preview",
      headers,
      payload: { adjustment: {}, rounding: "none" },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("proveedores, compras con costo y valorizado de stock (INV-07/INV-08, HU-132)", () => {
  const SUCURSAL = "eeeeeeee-0000-4000-8000-00000000000e";
  let supplierId = "";
  let idProducto = "";

  function fecha(diasDesdeHoy: number): string {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + diasDesdeHoy);
    return d.toISOString().slice(0, 10);
  }

  beforeAll(async () => {
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: "toxina-hu132", name: "Toxina HU-132", unit: "ml", cost: "0", price: "0" },
    });
    idProducto = producto.json().productId;
  });

  it("rechaza crear un proveedor sin nombre", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/inventory/suppliers",
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea un proveedor y aparece en el listado", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/inventory/suppliers",
      headers,
      payload: { name: "Bellesur" },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);
    supplierId = creado.json().supplierId;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/inventory/suppliers",
      headers,
    });
    expect(
      (listado.json().suppliers as { supplierId: string; name: string }[]).some(
        (s) => s.supplierId === supplierId && s.name === "Bellesur",
      ),
    ).toBe(true);
  });

  it("registra una compra (lote con proveedor, costo y factura) y sube el stock", async () => {
    const compra = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: SUCURSAL,
        productId: idProducto,
        code: `COMPRA-${Date.now()}`,
        quantity: 10,
        expiresAt: fecha(365),
        supplierId,
        unitCost: "15000.00",
        invoiceNumber: "A-0001-00001234",
      },
    });
    expect(compra.statusCode, JSON.stringify(compra.json())).toBe(201);

    const valorizado = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock/branch/${SUCURSAL}/valuation`,
      headers,
    });
    expect(valorizado.statusCode, JSON.stringify(valorizado.json())).toBe(200);
    const fila = (
      valorizado.json().rows as {
        productId: string;
        supplierId: string | null;
        unitCostMinor: string;
        remainingQty: string;
        valuedMinor: string;
      }[]
    ).find((r) => r.productId === idProducto);
    expect(fila).toMatchObject({
      supplierId,
      unitCostMinor: "1500000",
      remainingQty: "10.000",
      valuedMinor: "15000000",
    });
  });

  it("un lote sin costo (recibido por el flujo viejo de HU-126) no entra en el valorizado", async () => {
    const sinCosto = await app.inject({
      method: "POST",
      url: "/v1/inventory/lots",
      headers,
      payload: {
        branchId: SUCURSAL,
        productId: idProducto,
        code: `SIN-COSTO-${Date.now()}`,
        quantity: 3,
        expiresAt: fecha(365),
      },
    });
    const lotIdSinCosto = sinCosto.json().lotId;

    const valorizado = await app.inject({
      method: "GET",
      url: `/v1/inventory/stock/branch/${SUCURSAL}/valuation`,
      headers,
    });
    expect(
      (valorizado.json().rows as { lotId: string }[]).some((r) => r.lotId === lotIdSinCosto),
    ).toBe(false);
  });
});
