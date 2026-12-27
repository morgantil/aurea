/**
 * Pruebas de aceptación del módulo de clientes, contra la base local.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import {
  crearSesionDePrueba,
  crearUsuarioSinPermisos,
  type SesionDePrueba,
} from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c0c0c0c0-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let sesionAdmin: SesionDePrueba;

let patientId = "";
let tagId = "";
let adminUserId = "";

const ORIGINAL_ENCRYPTION_KEY = process.env.RECORDS_ENCRYPTION_KEY;

beforeAll(async () => {
  // la ficha clínica de la prueba de fusión (CLI-04) necesita la clave para cifrar su contenido.
  process.env.RECORDS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  await app.ready();
  const sesion = await crearSesionDePrueba(app, tenantId);
  sesionAdmin = sesion;
  headers = sesion.headers;
  adminUserId = sesion.userId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
  process.env.RECORDS_ENCRYPTION_KEY = ORIGINAL_ENCRYPTION_KEY;
});

describe("clientes", () => {
  it("rechaza un alta sin apellido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Ana" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea un cliente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Ana Gómez",
        document: "30.111.222",
        phone: "+54 9 11 4000-1001",
        email: "Ana.Gomez@Ejemplo.test",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    patientId = response.json().patientId;
    expect(response.json().duplicates).toEqual([]);
  });

  it("advierte duplicado por teléfono sin bloquear", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Ana Maria Gomez", phone: "1140001001" },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().duplicates[0]).toMatchObject({ motivo: "telefono", confianza: "alta" });
  });

  it("rechaza el mismo documento: es conflicto, no advertencia", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Otra Persona", document: "30111222" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("el alta queda auditada: quién, cuándo y con qué datos iniciales", async () => {
    const historial = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/patient/${patientId}`,
      headers,
    });
    expect(historial.statusCode, JSON.stringify(historial.json())).toBe(200);
    const alta = historial
      .json()
      .history.find((fila: { action: string }) => fila.action === "crm.patient.created");
    expect(alta).toBeDefined();
    expect(alta.detail).toMatchObject({ fullName: "Ana Gómez", document: "30.111.222" });
    expect(alta.actor_user_id).toBeTruthy();
    expect(alta.created_at).toBeTruthy();
  });

  it("busca por nombre, documento y teléfono", async () => {
    for (const q of ["Ana", "30111222", "1140001001"]) {
      const response = await app.inject({
        method: "GET",
        url: `/v1/crm/patients?q=${encodeURIComponent(q)}`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().patients.length).toBeGreaterThan(0);
    }
  });

  it("RT-10: pagina por cursor sin repetir ni saltear filas entre páginas", async () => {
    const prefijo = `CursorRT10-${Date.now()}`;
    for (let i = 0; i < 5; i += 1) {
      const alta = await app.inject({
        method: "POST",
        url: "/v1/crm/patients",
        headers,
        payload: { fullName: `${prefijo} ${i}`, document: `${prefijo}-${i}` },
      });
      expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    }

    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    do {
      const url: string = cursor
        ? `/v1/crm/patients?q=${encodeURIComponent(prefijo)}&limit=2&cursor=${encodeURIComponent(cursor)}`
        : `/v1/crm/patients?q=${encodeURIComponent(prefijo)}&limit=2`;
      const pagina = await app.inject({ method: "GET", url, headers });
      expect(pagina.statusCode, JSON.stringify(pagina.json())).toBe(200);
      const cuerpo = pagina.json() as { patients: { id: string }[]; nextCursor: string | null };
      expect(cuerpo.patients.length).toBeLessThanOrEqual(2);
      vistos.push(...cuerpo.patients.map((p) => p.id));
      cursor = cuerpo.nextCursor;
      paginas += 1;
      expect(paginas).toBeLessThan(10); // corta si algo entra en loop infinito
    } while (cursor);

    expect(vistos.length).toBe(5);
    expect(new Set(vistos).size).toBe(5); // sin repetidos entre páginas
    expect(paginas).toBeGreaterThanOrEqual(3); // 5 filas de a 2 por página: 3 páginas

    // un cursor ajeno (no generado por este endpoint) se rechaza, no se interpreta a ciegas
    const cursorInvalido = await app.inject({
      method: "GET",
      url: "/v1/crm/patients?cursor=no-es-un-cursor-valido",
      headers,
    });
    expect(cursorInvalido.statusCode, JSON.stringify(cursorInvalido.json())).toBe(400);
  });

  it("devuelve la ficha con etiquetas y consentimientos", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().full_name).toBe("Ana Gómez");
    expect(Array.isArray(response.json().tags)).toBe(true);
    expect(Array.isArray(response.json().consents)).toBe(true);
  });

  it("sin consentimiento no se puede contactar para marketing", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=marketing`,
      headers,
    });
    expect(response.json().allowed).toBe(false);
  });

  it("con consentimiento sí, y la transaccional siempre", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/consents`,
      headers,
      payload: { kind: "marketing", granted: true, source: "mostrador" },
    });
    const marketing = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=marketing`,
      headers,
    });
    expect(marketing.json().allowed).toBe(true);

    const transaccional = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=transactional`,
      headers,
    });
    expect(transaccional.json().allowed).toBe(true);
  });

  it("quien pide no ser contactado no recibe nada", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/status`,
      headers,
      payload: { status: "do_not_contact", reason: "lo pidió por teléfono" },
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}/contactable?kind=transactional`,
      headers,
    });
    expect(response.json().allowed).toBe(false);
    expect(response.json().reason).toContain("no ser contactado");
  });

  it("etiqueta un cliente", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/crm/tags",
      headers,
      payload: { name: "VIP", color: "#7c3aed" },
    });
    expect(creada.statusCode).toBe(201);
    tagId = creada.json().tagId;

    const asignada = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/tags`,
      headers,
      payload: { tagId },
    });
    expect(asignada.statusCode).toBe(200);

    const ficha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${patientId}`,
      headers,
    });
    expect(ficha.json().tags.map((t: { name: string }) => t.name)).toContain("VIP");
  });

  it("un cambio de consentimiento queda auditado con el anterior y el nuevo (RT-08, HU-084)", async () => {
    const primero = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/consents`,
      headers,
      payload: { kind: "whatsapp", granted: true, source: "mostrador" },
    });
    expect(primero.statusCode).toBe(200);

    const revocado = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/consents`,
      headers,
      payload: { kind: "whatsapp", granted: false, source: "mostrador" },
    });
    expect(revocado.statusCode).toBe(200);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient/${patientId}`,
      headers,
    });
    expect(historia.statusCode, JSON.stringify(historia.json())).toBe(200);
    const entradas = historia
      .json()
      .history.filter(
        (fila: { action: string; detail: { kind?: string } }) =>
          fila.action === "crm.consent.changed" && fila.detail?.kind === "whatsapp",
      );
    expect(entradas.length, JSON.stringify(entradas)).toBeGreaterThanOrEqual(2);
    const primera = entradas.find(
      (fila: { detail: { after?: boolean } }) => fila.detail.after === true,
    );
    const segunda = entradas.find(
      (fila: { detail: { after?: boolean } }) => fila.detail.after === false,
    );
    expect(primera.detail.before).toBeNull();
    expect(segunda.detail.before).toBe(true);
    expect(primera.actor_user_id).toBe(adminUserId);
  });
});

describe("cartera y responsable comercial (CLI-08, HU-087)", () => {
  let repUserId = "";
  let repHeaders: Record<string, string>;
  let miPatientId = "";
  let ajenoPatientId = "";

  beforeAll(async () => {
    const rep = await crearUsuarioSinPermisos(app, tenantId, sesionAdmin);
    repUserId = rep.userId;
    repHeaders = rep.headers;

    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `representante-${Date.now()}`,
        name: "Representante comercial",
        permissions: [
          { permission: "crm.patient.read", scope: "cartera" },
          { permission: "crm.patient.write", scope: "cartera" },
        ],
      },
    });
    const roleId = rol.json().roleId;
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: repUserId, roleId },
    });

    const mio = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente Propio", documentType: "dni", document: "11111111" },
    });
    miPatientId = mio.json().patientId;

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente Ajeno", documentType: "dni", document: "22222222" },
    });
    ajenoPatientId = ajeno.json().patientId;

    const asignar = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${miPatientId}/owner`,
      headers,
      payload: { ownerUserId: repUserId },
    });
    expect(asignar.statusCode, JSON.stringify(asignar.json())).toBe(200);
  });

  it("con alcance de cartera, no ve clientes de otro responsable ni sin asignar", async () => {
    const buscar = await app.inject({
      method: "GET",
      url: "/v1/crm/patients?q=Cliente",
      headers: repHeaders,
    });
    expect(buscar.statusCode).toBe(200);
    const ids = buscar.json().patients.map((p: { id: string }) => p.id);
    expect(ids).toContain(miPatientId);
    expect(ids).not.toContain(ajenoPatientId);

    const pedirAjeno = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${ajenoPatientId}`,
      headers: repHeaders,
    });
    expect(pedirAjeno.statusCode).toBe(404);

    const pedirPropio = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${miPatientId}`,
      headers: repHeaders,
    });
    expect(pedirPropio.statusCode).toBe(200);
  });

  it("con alcance de tenant, ve cualquier cliente con o sin responsable", async () => {
    const pedirAjeno = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${ajenoPatientId}`,
      headers,
    });
    expect(pedirAjeno.statusCode).toBe(200);
  });

  it("reasignación masiva actualiza varios clientes y queda auditada", async () => {
    const masiva = await app.inject({
      method: "POST",
      url: "/v1/crm/patients/owner/bulk",
      headers,
      payload: { patientIds: [miPatientId, ajenoPatientId], ownerUserId: adminUserId },
    });
    expect(masiva.statusCode, JSON.stringify(masiva.json())).toBe(200);
    expect(masiva.json().updated).toBe(2);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient/${miPatientId}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find(
        (fila: { action: string; detail: { after?: string } }) =>
          fila.action === "crm.patient.owner_changed" && fila.detail?.after === adminUserId,
      );
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
    expect(entrada.detail.before).toBe(repUserId);
  });

  it("con alcance de cartera, solo puede reasignar lo que ya es suyo", async () => {
    const intentoAjeno = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoPatientId}/owner`,
      headers: repHeaders,
      payload: { ownerUserId: repUserId },
    });
    expect(intentoAjeno.statusCode).toBe(404);
  });

  it("con alcance de cartera, solo puede anonimizar lo que ya es suyo (CLI-17, HU-089)", async () => {
    const intentoAjeno = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoPatientId}/anonymize`,
      headers: repHeaders,
    });
    expect(intentoAjeno.statusCode).toBe(404);
  });

  it("exporta a CSV el mismo listado que la búsqueda, para el mismo filtro (CLI-12, HU-088)", async () => {
    const buscar = await app.inject({
      method: "GET",
      url: "/v1/crm/patients?q=Cliente%20Propio",
      headers,
    });
    const idsListado = buscar
      .json()
      .patients.map((p: { id: string }) => p.id)
      .sort();

    const exportar = await app.inject({
      method: "GET",
      url: "/v1/crm/patients?q=Cliente%20Propio&format=csv",
      headers,
    });
    expect(exportar.statusCode, exportar.body).toBe(200);
    expect(exportar.headers["content-type"]).toContain("text/csv");
    expect(exportar.headers["content-disposition"]).toContain("attachment");

    const lineas = exportar.body.trim().split("\r\n");
    const idsExportados = lineas
      .slice(1)
      .map((linea) => linea.split(",")[0])
      .sort();
    expect(idsExportados).toEqual(idsListado);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient.export/${tenantId}`,
      headers,
    });
    expect(historia.statusCode, JSON.stringify(historia.json())).toBe(200);
    expect(historia.json().history.length).toBeGreaterThan(0);
  });
});

describe("anonimización (CLI-17, HU-089)", () => {
  it("borra los datos personales pero conserva el id y no guarda el valor anterior en la bitácora", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Persona A Anonimizar",
        documentType: "dni",
        document: "33333333",
        email: "anonimizar@demo.test",
        phone: "+5491100000099",
        notes: "nota sensible",
      },
    });
    const id = alta.json().patientId;

    const anonimizar = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${id}/anonymize`,
      headers,
    });
    expect(anonimizar.statusCode, JSON.stringify(anonimizar.json())).toBe(200);

    const ficha = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${id}`,
      headers,
    });
    expect(ficha.statusCode).toBe(200);
    expect(ficha.json().id).toBe(id);
    expect(ficha.json().document).toBeNull();
    expect(ficha.json().email).toBeNull();
    expect(ficha.json().phone).toBeNull();
    expect(ficha.json().notes).toBeNull();
    expect(ficha.json().full_name).not.toContain("Persona A Anonimizar");

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "crm.patient.anonymized");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
    expect(JSON.stringify(entrada.detail)).not.toContain("anonimizar@demo.test");
    expect(JSON.stringify(entrada.detail)).not.toContain("33333333");
    expect(JSON.stringify(entrada.detail)).not.toContain("nota sensible");
  });
});

describe("línea de tiempo unificada del cliente (CLI-09)", () => {
  const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
  let pacienteTimelineId = "";

  beforeAll(async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Timeline Prueba", document: `T${Date.now().toString().slice(-8)}` },
    });
    pacienteTimelineId = alta.json().patientId;

    // venta: por la API, igual patrón que el resto de la suite.
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: pacienteTimelineId },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Sesión", quantity: 1, unitPrice: "100.00" },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });

    // el resto de los eventos: inserción directa, para no tener que levantar servicio,
    // profesional, sesión de caja, proveedor de mensajería y storage de documentos reales solo
    // para esta prueba de lectura.
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at, status)
         VALUES ($1, $2, $3, gen_random_uuid(), gen_random_uuid(), now() - interval '10 days',
                 now() - interval '10 days' + interval '30 minutes', 'attended')`,
        [tenantId, BRANCH, pacienteTimelineId],
      );
      await tx.query(
        `INSERT INTO finance.payment (tenant_id, patient_id, branch_id, method, amount_minor, created_at)
         VALUES ($1, $2, $3, 'cash', 10000, now() - interval '20 days')`,
        [tenantId, pacienteTimelineId, BRANCH],
      );
      await tx.query(
        `INSERT INTO comms.message (tenant_id, channel, kind, patient_id, to_address, subject, body, status, created_at)
         VALUES ($1, 'whatsapp', 'transactional', $2, '+5491100000000', 'Recordatorio', 'Hola', 'sent', now() - interval '30 days')`,
        [tenantId, pacienteTimelineId],
      );
      await tx.query(
        `INSERT INTO documents.document
           (tenant_id, owner_type, owner_id, filename, content_type, size_bytes, sha256, storage_key, created_at)
         VALUES ($1, 'patient', $2, 'consentimiento.pdf', 'application/pdf', 100, 'x', $3, now() - interval '40 days')`,
        [tenantId, pacienteTimelineId, `timeline-${Date.now()}`],
      );
      await tx.query(
        `INSERT INTO portal.activity (tenant_id, patient_id, action, created_at)
         VALUES ($1, $2, 'login', now() - interval '50 days')`,
        [tenantId, pacienteTimelineId],
      );
    });
  });

  it("mezcla turnos, ventas, pagos, comunicaciones, documentos y accesos en orden cronológico", async () => {
    const respuesta = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${pacienteTimelineId}/timeline?limit=10`,
      headers,
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(200);
    const eventos = respuesta.json().events as { kind: string; occurredAt: string }[];
    const kinds = eventos.map((e) => e.kind);
    expect(kinds).toEqual(["venta", "turno", "pago", "comunicacion", "documento", "acceso"]);
    for (let i = 1; i < eventos.length; i++) {
      const anterior = eventos[i - 1];
      const actual = eventos[i];
      if (!anterior || !actual) throw new Error("evento inesperadamente ausente");
      expect(new Date(anterior.occurredAt).getTime()).toBeGreaterThanOrEqual(
        new Date(actual.occurredAt).getTime(),
      );
    }
  });

  it("pagina en el servidor: la segunda página no repite la primera", async () => {
    const primera = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${pacienteTimelineId}/timeline?limit=3&offset=0`,
      headers,
    });
    const segunda = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${pacienteTimelineId}/timeline?limit=3&offset=3`,
      headers,
    });
    expect(primera.json().events).toHaveLength(3);
    expect(segunda.json().events).toHaveLength(3);
    const primerosKinds = (primera.json().events as { kind: string }[]).map((e) => e.kind);
    const segundosKinds = (segunda.json().events as { kind: string }[]).map((e) => e.kind);
    expect(primerosKinds).not.toEqual(segundosKinds);
  });
});

describe("fusión de duplicados (CLI-04)", () => {
  const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
  let principalId = "";
  let secundarioId = "";
  let turnoId = "";
  let documentoId = "";
  let ventaId = "";
  let fichaId = "";

  beforeAll(async () => {
    const alta1 = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Fusión Principal", document: `F1${Date.now().toString().slice(-7)}` },
    });
    principalId = alta1.json().patientId;

    const alta2 = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Fusión Secundario", document: `F2${Date.now().toString().slice(-7)}` },
    });
    secundarioId = alta2.json().patientId;

    // etiqueta y consentimiento en común, a propósito: para probar que no colisiona la fusión.
    const etiqueta = await app.inject({
      method: "POST",
      url: "/v1/crm/tags",
      headers,
      payload: { name: `Fusión-${Date.now()}`, color: "#000000" },
    });
    const idEtiqueta = etiqueta.json().tagId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${principalId}/tags`,
      headers,
      payload: { tagId: idEtiqueta },
    });
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${secundarioId}/tags`,
      headers,
      payload: { tagId: idEtiqueta },
    });
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${principalId}/consents`,
      headers,
      payload: { kind: "marketing", granted: true },
    });
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${secundarioId}/consents`,
      headers,
      payload: { kind: "marketing", granted: false },
    });

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const turno = await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at, status)
         VALUES ($1, $2, $3, gen_random_uuid(), gen_random_uuid(), now() - interval '1 day',
                 now() - interval '1 day' + interval '30 minutes', 'attended')
         RETURNING id`,
        [tenantId, BRANCH, secundarioId],
      );
      turnoId = turno.rows[0].id;

      const documento = await tx.query(
        `INSERT INTO documents.document
           (tenant_id, owner_type, owner_id, filename, content_type, size_bytes, sha256, storage_key)
         VALUES ($1, 'patient', $2, 'ficha.pdf', 'application/pdf', 10, 'x', $3)
         RETURNING id`,
        [tenantId, secundarioId, `fusion-${Date.now()}`],
      );
      documentoId = documento.rows[0].id;
    });

    const venta = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: secundarioId },
    });
    ventaId = venta.json().quoteId;

    const plantilla = await app.inject({
      method: "POST",
      url: "/v1/records/templates",
      headers,
      payload: {
        code: `fusion-${Date.now()}`,
        name: "Evolución fusión",
        fields: [{ key: "motivo", label: "Motivo", type: "text", required: true }],
      },
    });
    const ficha = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId: secundarioId,
        branchId: BRANCH,
        templateId: plantilla.json().templateId,
        professionalId: "4e7e0000-3333-4333-8333-4e7e00004e7e",
        content: { motivo: "control" },
      },
    });
    fichaId = ficha.json().recordId;
  });

  it("mueve turnos, ventas, documentos e historial al principal, y el secundario queda como alias", async () => {
    const fusion = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${principalId}/merge`,
      headers,
      payload: { secondaryPatientId: secundarioId },
    });
    expect(fusion.statusCode, JSON.stringify(fusion.json())).toBe(200);
    expect(fusion.json().moved["scheduling.appointment"]).toBe(1);
    expect(fusion.json().moved["sales.quote"]).toBe(1);
    expect(fusion.json().moved["documents.document"]).toBe(1);
    expect(fusion.json().moved["records.record"]).toBe(1);
    // la etiqueta y el consentimiento ya existían en el principal: no se mueven, no chocan.
    expect(fusion.json().moved["crm.patient_tag"]).toBe(0);
    expect(fusion.json().moved["crm.consent"]).toBe(0);

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const turno = await tx.query("SELECT patient_id FROM scheduling.appointment WHERE id = $1", [
        turnoId,
      ]);
      expect(turno.rows[0].patient_id).toBe(principalId);

      const documento = await tx.query("SELECT owner_id FROM documents.document WHERE id = $1", [
        documentoId,
      ]);
      expect(documento.rows[0].owner_id).toBe(principalId);

      const venta = await tx.query("SELECT patient_id FROM sales.quote WHERE id = $1", [ventaId]);
      expect(venta.rows[0].patient_id).toBe(principalId);

      const ficha = await tx.query("SELECT patient_id FROM records.record WHERE id = $1", [
        fichaId,
      ]);
      expect(ficha.rows[0].patient_id).toBe(principalId);
    });

    const secundario = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${secundarioId}`,
      headers,
    });
    expect(secundario.json().alias_of).toBe(principalId);

    // el alias ya no aparece en la búsqueda normal, aunque siga existiendo por su propio id.
    const busqueda = await app.inject({
      method: "GET",
      url: `/v1/crm/patients?q=${encodeURIComponent("Fusión Secundario")}`,
      headers,
    });
    expect(busqueda.json().patients).toHaveLength(0);
  });

  it("la fusión queda auditada", async () => {
    const auditoria = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient/${principalId}`,
      headers,
    });
    const acciones = (auditoria.json().history as { action: string }[]).map((h) => h.action);
    expect(acciones).toContain("crm.patient.merged");
  });

  it("no se puede fusionar contra un alias", async () => {
    const otraPrincipal = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Otra Principal", document: `F3${Date.now().toString().slice(-7)}` },
    });
    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${otraPrincipal.json().patientId}/merge`,
      headers,
      payload: { secondaryPatientId: secundarioId },
    });
    expect(respuesta.statusCode).toBe(409);
  });

  it("se puede deshacer por registro: las filas movidas vuelven al secundario", async () => {
    const auditoria = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/crm.patient/${principalId}`,
      headers,
    });
    const entradaFusion = (
      auditoria.json().history as { action: string; detail: { mergeId: string } }[]
    ).find((h) => h.action === "crm.patient.merged");
    const mergeId = entradaFusion?.detail.mergeId;
    expect(mergeId).toBeTruthy();

    const deshecha = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/merges/${mergeId}/undo`,
      headers,
    });
    expect(deshecha.statusCode, JSON.stringify(deshecha.json())).toBe(200);

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const turno = await tx.query("SELECT patient_id FROM scheduling.appointment WHERE id = $1", [
        turnoId,
      ]);
      expect(turno.rows[0].patient_id).toBe(secundarioId);
    });

    const secundario = await app.inject({
      method: "GET",
      url: `/v1/crm/patients/${secundarioId}`,
      headers,
    });
    expect(secundario.json().alias_of).toBeNull();

    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/crm/patients/merges/${mergeId}/undo`,
      headers,
    });
    expect(otraVez.statusCode).toBe(409);
  });
});
