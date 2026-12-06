/**
 * Prueba de la lógica de enganche: qué llama el manejador según el estado al que llega el turno.
 * Sin base de datos: los puertos de cada módulo se simulan, porque ninguna pieza del trabajador
 * tiene hoy cobertura contra una base viva (ver HU-055, "Lo que no se prueba").
 */
import { DomainError } from "@aurea/kernel";
import { beforeEach, describe, expect, it, vi } from "vitest";

const accrueForAppointment = vi.fn().mockResolvedValue({ accrued: true });
const consumeForAppointment = vi.fn().mockResolvedValue({ applied: [], missing: [] });
const cancelAppointmentReminders = vi.fn().mockResolvedValue({ cancelled: 1 });
const enqueueMessage = vi.fn().mockResolvedValue({ messageId: "msg-1", status: "queued" });
const sendMensaje = vi.fn().mockResolvedValue({ providerId: "prov-1" });
const getMessagePort = vi.fn().mockReturnValue({ send: sendMensaje });
const getAppointmentSlot = vi.fn();
const waitlistMatches = vi.fn().mockResolvedValue([]);
const recordAccess = vi.fn().mockResolvedValue(undefined);
const resolveCancellationPolicy = vi.fn().mockResolvedValue(null);
const chargePenalty = vi.fn().mockResolvedValue({ entryId: "entry-1" });

vi.mock("@aurea/module-staff", () => ({ accrueForAppointment }));
vi.mock("@aurea/module-inventory", () => ({ consumeForAppointment }));
vi.mock("@aurea/module-comms", () => ({
  cancelAppointmentReminders,
  enqueueMessage,
  getMessagePort,
}));
vi.mock("@aurea/module-scheduling", () => ({
  getAppointmentSlot,
  resolveCancellationPolicy,
  waitlistMatches,
}));
vi.mock("@aurea/module-audit", () => ({ recordAccess }));
vi.mock("@aurea/module-finance", () => ({ chargePenalty }));

const {
  handleAppointmentStatusChanged,
  handleAppointmentRescheduled,
  handleUserInvited,
  handlePasswordResetRequested,
  handleUserLoggedIn,
  handleLoginFailed,
  handleRoleAssigned,
} = await import("./handlers.ts");

const TENANT_ID = "90a70000-1111-4111-8111-000000000001";
const APPOINTMENT_ID = "90a70000-2222-4222-8222-000000000002";
const BRANCH_ID = "90a70000-3333-4333-8333-000000000003";
const PROFESSIONAL_ID = "90a70000-4444-4444-8444-000000000004";
const SERVICE_ID = "90a70000-5555-4555-8555-000000000005";
const PATIENT_ID = "90a70000-6666-4666-8666-000000000006";

const TURNO_LIBERADO_FUTURO = {
  id: APPOINTMENT_ID,
  branchId: BRANCH_ID,
  professionalId: PROFESSIONAL_ID,
  professionalName: "Dra. Pérez",
  serviceId: SERVICE_ID,
  serviceName: "Limpieza facial",
  patientId: PATIENT_ID,
  startsAt: "2099-01-05T10:00:00.000Z",
  endsAt: "2099-01-05T10:30:00.000Z",
};

beforeEach(() => {
  accrueForAppointment.mockClear();
  consumeForAppointment.mockClear();
  cancelAppointmentReminders.mockClear();
  enqueueMessage.mockClear().mockResolvedValue({ messageId: "msg-1", status: "queued" });
  getAppointmentSlot.mockReset().mockResolvedValue(TURNO_LIBERADO_FUTURO);
  waitlistMatches.mockReset().mockResolvedValue([]);
  resolveCancellationPolicy.mockReset().mockResolvedValue(null);
  chargePenalty.mockClear().mockResolvedValue({ entryId: "entry-1" });
});

describe("manejador de scheduling.appointment.status_changed", () => {
  it("cuando el turno queda 'attended', devenga la comisión y descuenta el stock", async () => {
    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "attended" },
      "evt-1",
      TENANT_ID,
    );

    expect(accrueForAppointment).toHaveBeenCalledWith({ tenantId: TENANT_ID }, APPOINTMENT_ID);
    expect(consumeForAppointment).toHaveBeenCalledWith({ tenantId: TENANT_ID }, APPOINTMENT_ID);
    expect(cancelAppointmentReminders).not.toHaveBeenCalled();
  });

  it("cuando el turno queda 'cancelled', cancela los recordatorios en cola", async () => {
    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-2",
      TENANT_ID,
    );

    expect(cancelAppointmentReminders).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      APPOINTMENT_ID,
    );
    expect(accrueForAppointment).not.toHaveBeenCalled();
    expect(consumeForAppointment).not.toHaveBeenCalled();
  });

  it("sin política de cancelación, cancelar nunca penaliza (AGE-15, HU-091)", async () => {
    resolveCancellationPolicy.mockResolvedValue(null);
    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-2b",
      TENANT_ID,
    );
    expect(chargePenalty).not.toHaveBeenCalled();
  });

  it("cancelar dentro del plazo mínimo no penaliza (AGE-15, HU-091)", async () => {
    getAppointmentSlot.mockResolvedValue({
      ...TURNO_LIBERADO_FUTURO,
      startsAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    });
    resolveCancellationPolicy.mockResolvedValue({
      minimumNoticeHours: 24,
      penaltyMinor: 100_000n,
    });

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-2c",
      TENANT_ID,
    );
    expect(chargePenalty).not.toHaveBeenCalled();
  });

  it("cancelar fuera del plazo mínimo carga la penalidad a la cuenta del cliente (AGE-15, HU-091)", async () => {
    getAppointmentSlot.mockResolvedValue({
      ...TURNO_LIBERADO_FUTURO,
      startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    });
    resolveCancellationPolicy.mockResolvedValue({
      minimumNoticeHours: 24,
      penaltyMinor: 100_000n,
    });

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-2d",
      TENANT_ID,
    );

    expect(chargePenalty).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      expect.objectContaining({
        sourceType: "cancellation_penalty",
        sourceId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
        amountMinor: 100_000n,
      }),
    );
  });

  it("cuando se cancela y hay un anotado compatible, le ofrece el hueco por whatsapp (AGE-14)", async () => {
    waitlistMatches.mockResolvedValue([
      { id: "w-1", patient_id: PATIENT_ID, patient_name: "Ana", created_at: "2026-01-01" },
    ]);

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-4",
      TENANT_ID,
    );

    expect(getAppointmentSlot).toHaveBeenCalledWith({ tenantId: TENANT_ID }, APPOINTMENT_ID);
    expect(waitlistMatches).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      {
        branchId: BRANCH_ID,
        professionalId: PROFESSIONAL_ID,
        serviceId: SERVICE_ID,
        startsAt: TURNO_LIBERADO_FUTURO.startsAt,
        endsAt: TURNO_LIBERADO_FUTURO.endsAt,
      },
    );
    expect(enqueueMessage).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      expect.objectContaining({
        patientId: PATIENT_ID,
        channel: "whatsapp",
        templateCode: "oferta-hueco-liberado",
      }),
    );
  });

  it("cuando se cancela y nadie coincide en la lista de espera, no manda nada", async () => {
    waitlistMatches.mockResolvedValue([]);

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-5",
      TENANT_ID,
    );

    expect(enqueueMessage).not.toHaveBeenCalled();
  });

  it("si hay varios anotados compatibles, solo le ofrece al primero", async () => {
    waitlistMatches.mockResolvedValue([
      { id: "w-1", patient_id: PATIENT_ID, patient_name: "Primera", created_at: "2026-01-01" },
      { id: "w-2", patient_id: "otro-paciente", patient_name: "Segunda", created_at: "2026-01-02" },
    ]);

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-6",
      TENANT_ID,
    );

    expect(enqueueMessage).toHaveBeenCalledTimes(1);
    expect(enqueueMessage).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      expect.objectContaining({ patientId: PATIENT_ID }),
    );
  });

  it("si falta la plantilla 'oferta-hueco-liberado', no revienta el resto del manejo del evento", async () => {
    waitlistMatches.mockResolvedValue([
      { id: "w-1", patient_id: PATIENT_ID, patient_name: "Ana", created_at: "2026-01-01" },
    ]);
    enqueueMessage.mockRejectedValue(
      new DomainError("NOT_FOUND", "no existe la plantilla", { code: "oferta-hueco-liberado" }),
    );

    await expect(
      handleAppointmentStatusChanged(
        { appointmentId: APPOINTMENT_ID, to: "cancelled" },
        "evt-7",
        TENANT_ID,
      ),
    ).resolves.not.toThrow();

    expect(cancelAppointmentReminders).toHaveBeenCalled();
  });

  it("un turno liberado que ya pasó no ofrece nada", async () => {
    getAppointmentSlot.mockResolvedValue({
      ...TURNO_LIBERADO_FUTURO,
      startsAt: "2020-01-05T10:00:00.000Z",
      endsAt: "2020-01-05T10:30:00.000Z",
    });

    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "cancelled" },
      "evt-8",
      TENANT_ID,
    );

    expect(waitlistMatches).not.toHaveBeenCalled();
    expect(enqueueMessage).not.toHaveBeenCalled();
  });

  it("otros estados (no_show, rescheduled, ...) no disparan nada todavía", async () => {
    await handleAppointmentStatusChanged(
      { appointmentId: APPOINTMENT_ID, to: "no_show" },
      "evt-3",
      TENANT_ID,
    );

    expect(accrueForAppointment).not.toHaveBeenCalled();
    expect(consumeForAppointment).not.toHaveBeenCalled();
    expect(cancelAppointmentReminders).not.toHaveBeenCalled();
  });
});

describe("manejador de scheduling.appointment.rescheduled", () => {
  const TURNO_VIEJO_ID = "90a70000-7777-4777-8777-000000000007";
  const TURNO_NUEVO_ID = "90a70000-8888-4888-8888-000000000008";

  it("cancela los recordatorios en cola del turno viejo, no del nuevo", async () => {
    await handleAppointmentRescheduled(
      { from: TURNO_VIEJO_ID, to: TURNO_NUEVO_ID, reason: null },
      "evt-9",
      TENANT_ID,
    );

    expect(cancelAppointmentReminders).toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      TURNO_VIEJO_ID,
    );
    expect(cancelAppointmentReminders).not.toHaveBeenCalledWith(
      { tenantId: TENANT_ID },
      TURNO_NUEVO_ID,
    );
  });

  it("no toca nada más (ni comisión, ni stock, ni oferta a la lista de espera)", async () => {
    await handleAppointmentRescheduled(
      { from: TURNO_VIEJO_ID, to: TURNO_NUEVO_ID, reason: null },
      "evt-10",
      TENANT_ID,
    );

    expect(accrueForAppointment).not.toHaveBeenCalled();
    expect(consumeForAppointment).not.toHaveBeenCalled();
    expect(enqueueMessage).not.toHaveBeenCalled();
  });
});

describe("invitaciones y recuperación de contraseña (IAM-08/09, HU-081)", () => {
  beforeEach(() => {
    sendMensaje.mockClear();
  });

  it("invitación: manda el correo con el enlace y el token, al destinatario correcto", async () => {
    await handleUserInvited(
      { email: "nueva@demo.test", fullName: "Nueva Persona", token: "token-secreto-123" },
      "evt-11",
    );

    expect(sendMensaje).toHaveBeenCalledTimes(1);
    const llamada = sendMensaje.mock.calls.at(0);
    if (!llamada) throw new Error("no se llamó al puerto de mensajes");
    const [enviado] = llamada;
    expect(enviado.channel).toBe("email");
    expect(enviado.to).toBe("nueva@demo.test");
    expect(enviado.body).toContain("token-secreto-123");
    expect(enviado.body).toContain("Nueva Persona");
  });

  it("recuperación de contraseña: manda el correo con el enlace y el token", async () => {
    await handlePasswordResetRequested(
      { email: "recupera@demo.test", fullName: "Recupera Persona", token: "token-reset-456" },
      "evt-12",
    );

    expect(sendMensaje).toHaveBeenCalledTimes(1);
    const llamada = sendMensaje.mock.calls.at(0);
    if (!llamada) throw new Error("no se llamó al puerto de mensajes");
    const [enviado] = llamada;
    expect(enviado.channel).toBe("email");
    expect(enviado.to).toBe("recupera@demo.test");
    expect(enviado.body).toContain("token-reset-456");
  });
});

describe("auditoría de eventos de IAM (IAM-14, AUD-01, HU-085)", () => {
  const USER_ID = "90a70000-7777-4777-8777-000000000007";
  const ROLE_ID = "90a70000-8888-4888-8888-000000000008";

  beforeEach(() => {
    recordAccess.mockClear();
  });

  it("un login exitoso queda auditado con el usuario y si usó segundo factor", async () => {
    await handleUserLoggedIn({ userId: USER_ID, mfa: true }, "evt-20", TENANT_ID);

    expect(recordAccess).toHaveBeenCalledTimes(1);
    const llamada1 = recordAccess.mock.calls.at(0);
    if (!llamada1) throw new Error("no se llamó a recordAccess");
    const [contexto, entrada] = llamada1;
    expect(contexto).toMatchObject({ tenantId: TENANT_ID });
    expect(entrada).toMatchObject({
      action: "iam.user.logged_in",
      entityType: "iam.user",
      entityId: USER_ID,
      detail: { mfa: true },
    });
  });

  it("un login fallido queda auditado con los intentos acumulados", async () => {
    await handleLoginFailed(
      { userId: USER_ID, attempts: 3, lockedUntil: null },
      "evt-21",
      TENANT_ID,
    );

    expect(recordAccess).toHaveBeenCalledTimes(1);
    const llamada2 = recordAccess.mock.calls.at(0);
    if (!llamada2) throw new Error("no se llamó a recordAccess");
    const [, entrada] = llamada2;
    expect(entrada).toMatchObject({
      action: "iam.login.failed",
      entityType: "iam.user",
      entityId: USER_ID,
      detail: { attempts: 3, lockedUntil: null },
    });
  });

  it("otorgar un rol queda auditado", async () => {
    await handleRoleAssigned(
      { userId: USER_ID, roleId: ROLE_ID, branchId: BRANCH_ID },
      "evt-22",
      TENANT_ID,
    );

    expect(recordAccess).toHaveBeenCalledTimes(1);
    const llamada3 = recordAccess.mock.calls.at(0);
    if (!llamada3) throw new Error("no se llamó a recordAccess");
    const [, entrada] = llamada3;
    expect(entrada).toMatchObject({
      action: "iam.role.assigned",
      entityType: "iam.user",
      entityId: USER_ID,
      detail: { roleId: ROLE_ID, branchId: BRANCH_ID },
    });
  });
});
