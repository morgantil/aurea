/**
 * Prueba de la lógica de enganche: qué llama el manejador según el estado al que llega el turno.
 * Sin base de datos: los puertos de cada módulo se simulan, porque ninguna pieza del trabajador
 * tiene hoy cobertura contra una base viva (ver HU-055, "Lo que no se prueba").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const accrueForAppointment = vi.fn().mockResolvedValue({ accrued: true });
const consumeForAppointment = vi.fn().mockResolvedValue({ applied: [], missing: [] });
const cancelAppointmentReminders = vi.fn().mockResolvedValue({ cancelled: 1 });

vi.mock("@aurea/module-staff", () => ({ accrueForAppointment }));
vi.mock("@aurea/module-inventory", () => ({ consumeForAppointment }));
vi.mock("@aurea/module-comms", () => ({ cancelAppointmentReminders }));

const { handleAppointmentStatusChanged } = await import("./handlers.ts");

const TENANT_ID = "90a70000-1111-4111-8111-000000000001";
const APPOINTMENT_ID = "90a70000-2222-4222-8222-000000000002";

beforeEach(() => {
  accrueForAppointment.mockClear();
  consumeForAppointment.mockClear();
  cancelAppointmentReminders.mockClear();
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
