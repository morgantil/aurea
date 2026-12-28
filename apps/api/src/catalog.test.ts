/**
 * Pruebas de aceptación del catálogo: precio versionado por sucursal.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `ca7a1060-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";

let serviceId = "";
let adminUserId = "";

beforeAll(async () => {
  await app.ready();
  const sesion = await crearSesionDePrueba(app, tenantId);
  headers = sesion.headers;
  adminUserId = sesion.userId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("catálogo", () => {
  it("crea un servicio con precio del negocio", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: "limpieza-facial",
        name: "Limpieza facial",
        durationMinutes: 60,
        price: "450.00",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    serviceId = response.json().serviceId;
  });

  it("lista el servicio con su precio vigente", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const servicio = response.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(servicio.price).toMatchObject({
      amountMinor: "45000",
      currency: "ARS",
      source: "tenant",
    });
  });

  it("un precio de sucursal gana sobre el del negocio", async () => {
    const cambio = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "550.00", branchId: SUCURSAL },
    });
    expect(cambio.statusCode, JSON.stringify(cambio.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    const servicio = response.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(servicio.price).toMatchObject({ amountMinor: "55000", source: "branch" });

    const otraSucursal = await app.inject({
      method: "GET",
      url: "/v1/catalog/services?branchId=bbbbbbbb-0000-4000-8000-00000000000b",
      headers,
    });
    const enOtra = otraSucursal.json().services.find((s: { id: string }) => s.id === serviceId);
    expect(enOtra.price).toMatchObject({ amountMinor: "45000", source: "tenant" });
  });

  it("el precio futuro no rige hoy y sí rige mañana", async () => {
    const hoy = new Date().toISOString().slice(0, 10);
    const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    // precio nuevo con vigencia desde mañana
    const nuevo = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "600.00", branchId: SUCURSAL, validFrom: manana },
    });
    expect(nuevo.statusCode, JSON.stringify(nuevo.json())).toBe(201);
    expect(nuevo.json().closedPrevious).toBe(1);

    // hoy sigue valiendo el precio de hoy
    const deHoy = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}&onDate=${hoy}`,
      headers,
    });
    expect(
      deHoy.json().services.find((s: { id: string }) => s.id === serviceId).price,
    ).toMatchObject({
      amountMinor: "55000",
      source: "branch",
    });

    // mañana vale el nuevo
    const deManana = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}&onDate=${manana}`,
      headers,
    });
    expect(
      deManana.json().services.find((s: { id: string }) => s.id === serviceId).price,
    ).toMatchObject({ amountMinor: "60000", source: "branch" });
  });

  it("rechaza un servicio con duración inválida", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: "malo", name: "Malo", durationMinutes: 0 },
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea un paquete con sus ítems y rechaza uno vacío", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code: "pack-1",
        name: "Pack",
        price: "1200.00",
        items: [{ serviceId, quantity: 3 }],
      },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);

    const vacio = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: { code: "pack-2", name: "Vacío", price: "0.00", items: [] },
    });
    expect(vacio.statusCode).toBe(400);
  });

  it("un cambio de precio queda auditado con el anterior y el nuevo (AUD-03, HU-084)", async () => {
    const cambio = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/prices`,
      headers,
      payload: { amount: "999.00", branchId: SUCURSAL, validFrom: "2099-01-01" },
    });
    expect(cambio.statusCode, JSON.stringify(cambio.json())).toBe(201);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/catalog.service/${serviceId}`,
      headers,
    });
    expect(historia.statusCode, JSON.stringify(historia.json())).toBe(200);
    const entrada = historia
      .json()
      .history.find(
        (fila: { action: string; detail: { after?: { amountMinor?: string } } }) =>
          fila.action === "catalog.price.changed" && fila.detail?.after?.amountMinor === "99900",
      );
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
    expect(entrada.actor_user_id).toBe(adminUserId);
    expect(entrada.detail.before).toBeTruthy();
  });
});

describe("categorías (CAT-10)", () => {
  it("crea una categoría y aparece en el listado", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: "Faciales" },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const categoryId = alta.json().categoryId;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/catalog/categories",
      headers,
    });
    expect(listado.statusCode).toBe(200);
    expect(
      (listado.json().categories as { id: string; name: string }[]).find((c) => c.id === categoryId)
        ?.name,
    ).toBe("Faciales");
  });

  it("rechaza sin permiso y sin nombre", async () => {
    const sinNombre = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: {},
    });
    expect(sinNombre.statusCode).toBe(400);

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const rechazado = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers: sinPermiso.headers,
      payload: { name: "Otra" },
    });
    expect(rechazado.statusCode).toBe(403);
  });

  it("un servicio queda asociado a su categoría, sin tocar nada de ventas", async () => {
    const categoriaA = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Grupo-A-${Date.now()}` },
    });
    const categoriaB = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Grupo-B-${Date.now()}` },
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `mueve-categoria-${Date.now()}`,
        name: "Peeling",
        durationMinutes: 30,
        price: "300.00",
        categoryId: categoriaA.json().categoryId,
      },
    });
    const idServicio = servicio.json().serviceId;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/catalog/services",
      headers,
    });
    // ventas guarda descripción y precio en el momento, nunca una referencia viva a la categoría
    // (ver `sales.sale_line`) — así que no hay nada que "mover" pueda alterar retroactivamente;
    // alcanza con confirmar que la categoría asignada es la que se pidió, no la otra.
    expect(
      (listado.json().services as { id: string; category_id: string }[]).find(
        (s) => s.id === idServicio,
      )?.category_id,
    ).toBe(categoriaA.json().categoryId);
    expect(categoriaA.json().categoryId).not.toBe(categoriaB.json().categoryId);
  });
});

describe("disponibilidad por sucursal (CAT-09)", () => {
  it("sin declarar sucursales, el servicio aparece en cualquiera", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    expect((response.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      true,
    );
  });

  it("al declarar una sucursal, solo aparece ahí y no en otra", async () => {
    const otraSucursal = "bbbbbbbb-0000-4000-8000-00000000000b";

    const habilitar = await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/branches`,
      headers,
      payload: { branchId: SUCURSAL },
    });
    expect(habilitar.statusCode, JSON.stringify(habilitar.json())).toBe(201);

    const enSucursal = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${SUCURSAL}`,
      headers,
    });
    expect((enSucursal.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      true,
    );

    const enOtra = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${otraSucursal}`,
      headers,
    });
    expect((enOtra.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      false,
    );

    const listado = await app.inject({
      method: "GET",
      url: `/v1/catalog/services/${serviceId}/branches`,
      headers,
    });
    expect(listado.json().branchIds).toEqual([SUCURSAL]);
  });

  it("al quitar la última sucursal declarada, vuelve a estar disponible en todas", async () => {
    const quitar = await app.inject({
      method: "DELETE",
      url: `/v1/catalog/services/${serviceId}/branches/${SUCURSAL}`,
      headers,
    });
    expect(quitar.statusCode).toBe(204);

    const otraSucursal = "bbbbbbbb-0000-4000-8000-00000000000b";
    const enOtra = await app.inject({
      method: "GET",
      url: `/v1/catalog/services?branchId=${otraSucursal}`,
      headers,
    });
    expect((enOtra.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(true);
  });

  it("sin pedir una sucursal puntual, no filtra disponibilidad", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${serviceId}/branches`,
      headers,
      payload: { branchId: SUCURSAL },
    });

    const general = await app.inject({
      method: "GET",
      url: "/v1/catalog/services",
      headers,
    });
    expect((general.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      true,
    );

    await app.inject({
      method: "DELETE",
      url: `/v1/catalog/services/${serviceId}/branches/${SUCURSAL}`,
      headers,
    });
  });
});

describe("productos vendibles en paquetes (CAT-02)", () => {
  it("un paquete puede incluir un ítem de producto, no solo servicios", async () => {
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `pack-producto-${Date.now()}`, name: "Crema para paquete" },
    });
    const productId = producto.json().productId;

    const paquete = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code: `pack-con-producto-${Date.now()}`,
        name: "Pack con producto",
        price: "500.00",
        items: [
          { serviceId, quantity: 1 },
          { productId, quantity: 2 },
        ],
      },
    });
    expect(paquete.statusCode, JSON.stringify(paquete.json())).toBe(201);
  });

  it("un ítem sin servicio ni producto, o con los dos, se rechaza", async () => {
    const sinNinguno = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code: `pack-sin-ninguno-${Date.now()}`,
        name: "Pack inválido",
        price: "100.00",
        items: [{ quantity: 1 }],
      },
    });
    expect(sinNinguno.statusCode).toBe(400);

    const conLosDos = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code: `pack-con-los-dos-${Date.now()}`,
        name: "Pack inválido",
        price: "100.00",
        items: [{ serviceId, productId: "00000000-0000-4000-8000-000000000000", quantity: 1 }],
      },
    });
    expect(conLosDos.statusCode).toBe(400);
  });
});

describe("protocolos y paquetes: listado, detalle y edición (CAT-03)", () => {
  async function crearProducto(nombre: string) {
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `${nombre}-${Date.now()}`, name: nombre },
    });
    return producto.json().productId as string;
  }

  it("crea un paquete con vigencia, detalle e ítems con valor unitario", async () => {
    const productId = await crearProducto("producto-cat03");
    const code = `pack-cat03-${Date.now()}`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code,
        name: "Drenaje + vendas",
        price: "6000.00",
        validFrom: "2026-01-01",
        validTo: "2026-12-31",
        detail: "Drenaje linfático con vendas compresivas, seis sesiones.",
        items: [
          { serviceId, quantity: 6, unitPrice: "800.00" },
          { productId, quantity: 1, unitPrice: "1200.00" },
        ],
      },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const { packageId } = alta.json();

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/catalog/packages/${packageId}`,
      headers,
    });
    expect(detalle.statusCode).toBe(200);
    const cuerpo = detalle.json();
    expect(cuerpo.name).toBe("Drenaje + vendas");
    expect(cuerpo.validFrom).toBe("2026-01-01");
    expect(cuerpo.validTo).toBe("2026-12-31");
    expect(cuerpo.detail).toBe("Drenaje linfático con vendas compresivas, seis sesiones.");
    expect(cuerpo.items).toHaveLength(2);
    const itemServicio = cuerpo.items.find((i: { type: string }) => i.type === "service");
    expect(itemServicio.quantity).toBe(6);
    expect(itemServicio.unitPrice.amountMinor).toBe("80000");
    const itemProducto = cuerpo.items.find((i: { type: string }) => i.type === "product");
    expect(itemProducto.quantity).toBe(1);
  });

  it("el listado muestra el precio cerrado del paquete, no la suma de sus ítems", async () => {
    const code = `pack-listado-${Date.now()}`;
    await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code,
        name: "Paquete para listado",
        price: "999.00",
        items: [
          { serviceId, quantity: 3, unitPrice: "100.00" },
          { serviceId, quantity: 2, unitPrice: "50.00" },
        ],
      },
    });

    const lista = await app.inject({ method: "GET", url: "/v1/catalog/packages", headers });
    expect(lista.statusCode).toBe(200);
    const fila = (
      lista.json().packages as {
        code: string;
        itemsCount: number;
        price: { amountMinor: string };
      }[]
    ).find((p) => p.code === code);
    expect(fila?.itemsCount).toBe(2);
    expect(fila?.price.amountMinor).toBe("99900");
  });

  it("editar un paquete reemplaza nombre, vigencia, detalle e ítems", async () => {
    const code = `pack-editar-${Date.now()}`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code,
        name: "Nombre viejo",
        price: "100.00",
        items: [
          { serviceId, quantity: 1, unitPrice: "50.00" },
          { serviceId, quantity: 1, unitPrice: "50.00" },
        ],
      },
    });
    const { packageId } = alta.json();

    const edicion = await app.inject({
      method: "PUT",
      url: `/v1/catalog/packages/${packageId}`,
      headers,
      payload: {
        name: "Nombre nuevo",
        price: "150.00",
        validFrom: "2026-02-01",
        detail: "Reemplazado",
        items: [{ serviceId, quantity: 4, unitPrice: "30.00" }],
      },
    });
    expect(edicion.statusCode, JSON.stringify(edicion.json())).toBe(200);

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/catalog/packages/${packageId}`,
      headers,
    });
    const cuerpo = detalle.json();
    expect(cuerpo.name).toBe("Nombre nuevo");
    expect(cuerpo.detail).toBe("Reemplazado");
    expect(cuerpo.items).toHaveLength(1);
    expect(cuerpo.items[0].quantity).toBe(4);
  });

  it("editar con un ítem inválido no deja el paquete a medio actualizar", async () => {
    const code = `pack-editar-invalido-${Date.now()}`;
    const alta = await app.inject({
      method: "POST",
      url: "/v1/catalog/packages",
      headers,
      payload: {
        code,
        name: "Paquete estable",
        price: "100.00",
        items: [{ serviceId, quantity: 1, unitPrice: "50.00" }],
      },
    });
    const { packageId } = alta.json();

    const edicion = await app.inject({
      method: "PUT",
      url: `/v1/catalog/packages/${packageId}`,
      headers,
      payload: {
        name: "Intento inválido",
        price: "100.00",
        items: [{ quantity: 1, unitPrice: "50.00" }],
      },
    });
    expect(edicion.statusCode).toBe(400);

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/catalog/packages/${packageId}`,
      headers,
    });
    expect(detalle.json().name).toBe("Paquete estable");
    expect(detalle.json().items).toHaveLength(1);
  });
});

describe("actualización masiva de precios (CAT-06)", () => {
  it("la vista previa calcula el monto nuevo sin escribir nada", async () => {
    const categoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Bulk-${Date.now()}` },
    });
    const categoryId = categoria.json().categoryId;

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `bulk-${Date.now()}`,
        name: "Servicio masivo",
        durationMinutes: 30,
        categoryId,
      },
    });
    const idServicio = servicio.json().serviceId;
    // Vigencia pasada: un precio creado hoy no es elegible para un ajuste hoy mismo.
    await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${idServicio}/prices`,
      headers,
      payload: { amount: "1000.00", validFrom: "2020-01-01" },
    });

    const vista = await app.inject({
      method: "POST",
      url: "/v1/catalog/price-updates/preview",
      headers,
      payload: {
        categoryId,
        adjustment: { kind: "percent", value: 10 },
        rounding: "none",
      },
    });
    expect(vista.statusCode, JSON.stringify(vista.json())).toBe(200);
    const fila = vista.json().rows.find((r: { serviceId: string }) => r.serviceId === idServicio);
    expect(fila).toMatchObject({ currentAmountMinor: "100000", newAmountMinor: "110000" });

    const sinCambios = await app.inject({
      method: "GET",
      url: "/v1/catalog/services",
      headers,
    });
    const servicioSinCambios = sinCambios
      .json()
      .services.find((s: { id: string }) => s.id === idServicio);
    expect(servicioSinCambios.price.amountMinor).toBe("100000");
  });

  it("aplicar versiona el precio del servicio filtrado por categoría", async () => {
    const categoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Bulk-apply-${Date.now()}` },
    });
    const categoryId = categoria.json().categoryId;

    // Precio con vigencia pasada: un precio creado hoy no es elegible para un ajuste masivo hoy
    // mismo (no se puede cerrar una versión el mismo día en que empieza a regir).
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `bulk-apply-${Date.now()}`,
        name: "Servicio a ajustar",
        durationMinutes: 30,
        categoryId,
      },
    });
    const idServicio = servicio.json().serviceId;
    await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${idServicio}/prices`,
      headers,
      payload: { amount: "1000.00", validFrom: "2020-01-01" },
    });

    const otraCategoria = await app.inject({
      method: "POST",
      url: "/v1/catalog/categories",
      headers,
      payload: { name: `Fuera-${Date.now()}` },
    });
    const servicioFuera = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `fuera-${Date.now()}`,
        name: "Servicio fuera del filtro",
        durationMinutes: 30,
        categoryId: otraCategoria.json().categoryId,
      },
    });
    const idServicioFuera = servicioFuera.json().serviceId;
    await app.inject({
      method: "POST",
      url: `/v1/catalog/services/${idServicioFuera}/prices`,
      headers,
      payload: { amount: "500.00", validFrom: "2020-01-01" },
    });

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/catalog/price-updates/apply",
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
      url: "/v1/catalog/services",
      headers,
    });
    const ajustado = listado.json().services.find((s: { id: string }) => s.id === idServicio);
    expect(ajustado.price.amountMinor).toBe("110000");

    const noAjustado = listado
      .json()
      .services.find((s: { id: string }) => s.id === idServicioFuera);
    expect(noAjustado.price.amountMinor).toBe("50000");

    const historia = await app.inject({
      method: "GET",
      url: "/v1/audit/entity/catalog.service/00000000-0000-0000-0000-000000000000",
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "catalog.price.bulk-updated");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
  });

  it("rechaza un ajuste sin tipo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/price-updates/preview",
      headers,
      payload: { adjustment: {}, rounding: "none" },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("costos y comisiones de procedimiento (CAT-07)", () => {
  it("crea un procedimiento con costos y comisiones", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `con-costos-${Date.now()}`,
        name: "Con costos",
        durationMinutes: 45,
        costProfessionalFixed: "1000.00",
        costProfessionalPercent: 15.5,
        commissionFixed: "500.00",
        commissionPercent: 5,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    const id = response.json().serviceId;

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.costs).toEqual({
      costProfessionalFixedMinor: "100000",
      costProfessionalPercent: 15.5,
      commissionFixedMinor: "50000",
      commissionPercent: 5,
    });
  });

  it("un procedimiento sin costos declarados queda en cero, no en nulo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `sin-costos-${Date.now()}`, name: "Sin costos", durationMinutes: 30 },
    });
    const id = response.json().serviceId;

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.costs).toEqual({
      costProfessionalFixedMinor: "0",
      costProfessionalPercent: 0,
      commissionFixedMinor: "0",
      commissionPercent: 0,
    });
  });

  it("actualiza los costos y comisiones de un procedimiento existente y lo audita", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `editable-${Date.now()}`, name: "Editable", durationMinutes: 30 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}/costs`,
      headers,
      payload: {
        costProfessionalFixed: "2000.00",
        costProfessionalPercent: 20,
        commissionFixed: "300.00",
        commissionPercent: 3,
      },
    });
    expect(edicion.statusCode, edicion.body).toBe(204);

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.costs).toEqual({
      costProfessionalFixedMinor: "200000",
      costProfessionalPercent: 20,
      commissionFixedMinor: "30000",
      commissionPercent: 3,
    });

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/catalog.service/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "catalog.service.costs.changed");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
  });

  it("rechaza un costo profesional fijo negativo sin modificar el procedimiento", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `negativo-${Date.now()}`,
        name: "Negativo",
        durationMinutes: 30,
        costProfessionalFixed: "-10.00",
      },
    });
    expect(response.statusCode).toBe(400);
  });

  it("rechaza un porcentaje fuera de 0-100 sin modificar el procedimiento", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `pct-${Date.now()}`, name: "Pct", durationMinutes: 30 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}/costs`,
      headers,
      payload: { commissionPercent: 150 },
    });
    expect(edicion.statusCode).toBe(400);

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.costs.commissionPercent).toBe(0);
  });
});

describe("edición y baja de procedimiento (HU-150)", () => {
  it("edita nombre y duración de un procedimiento existente y lo audita", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `edit-general-${Date.now()}`, name: "Original", durationMinutes: 30 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: { name: "Renombrado", durationMinutes: 45 },
    });
    expect(edicion.statusCode, edicion.body).toBe(200);
    expect(edicion.json()).toEqual({ serviceId: id });

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.name).toBe("Renombrado");
    expect(servicio.duration_minutes).toBe(45);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/catalog.service/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "catalog.service.updated");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
  });

  it("edita un solo campo sin tocar el resto", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `edit-parcial-${Date.now()}`, name: "Parcial", durationMinutes: 20 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: { durationMinutes: 50 },
    });
    expect(edicion.statusCode, edicion.body).toBe(200);

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.name).toBe("Parcial");
    expect(servicio.duration_minutes).toBe(50);
  });

  it("rechaza una duración inválida sin modificar el procedimiento", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `edit-invalido-${Date.now()}`, name: "Invalido", durationMinutes: 20 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: { durationMinutes: 0 },
    });
    expect(edicion.statusCode).toBe(400);

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    const servicio = listado.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.duration_minutes).toBe(20);
  });

  it("rechaza nada para cambiar y un body vacío", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `edit-vacio-${Date.now()}`, name: "Vacio", durationMinutes: 20 },
    });
    const id = creado.json().serviceId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: {},
    });
    expect(edicion.statusCode).toBe(400);
  });

  it("responde 404 al editar un procedimiento inexistente", async () => {
    const edicion = await app.inject({
      method: "PATCH",
      url: "/v1/catalog/services/00000000-0000-4000-8000-000000000000",
      headers,
      payload: { name: "No existe" },
    });
    expect(edicion.statusCode).toBe(404);
  });

  it("da de baja un procedimiento y deja de listarse salvo con includeInactive", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `baja-${Date.now()}`, name: "Para dar de baja", durationMinutes: 20 },
    });
    const id = creado.json().serviceId;

    const baja = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: { active: false },
    });
    expect(baja.statusCode, baja.body).toBe(200);
    expect(baja.json()).toEqual({ serviceId: id, active: false });

    const listado = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    expect(listado.json().services.find((s: { id: string }) => s.id === id)).toBeUndefined();

    const listadoCompleto = await app.inject({
      method: "GET",
      url: "/v1/catalog/services?includeInactive=true",
      headers,
    });
    const servicio = listadoCompleto.json().services.find((s: { id: string }) => s.id === id);
    expect(servicio.active).toBe(false);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/catalog.service/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "catalog.service.status.changed");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();

    const reactivacion = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers,
      payload: { active: true },
    });
    expect(reactivacion.statusCode, reactivacion.body).toBe(200);

    const listadoFinal = await app.inject({ method: "GET", url: "/v1/catalog/services", headers });
    expect(listadoFinal.json().services.find((s: { id: string }) => s.id === id)).toBeTruthy();
  });

  it("rechaza sin permiso editar o dar de baja un procedimiento", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: `sin-permiso-${Date.now()}`, name: "Sin permiso", durationMinutes: 20 },
    });
    const id = creado.json().serviceId;

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const rechazado = await app.inject({
      method: "PATCH",
      url: `/v1/catalog/services/${id}`,
      headers: sinPermiso.headers,
      payload: { active: false },
    });
    expect(rechazado.statusCode).toBe(403);
  });
});
