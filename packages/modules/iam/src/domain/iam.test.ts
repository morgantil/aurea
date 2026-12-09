import { describe, expect, it } from "vitest";
import { totpEnrollmentOverdue } from "./iam.ts";

describe("TOTP obligatorio para roles administrativos (IAM-03, ADR-015, HU-118)", () => {
  it("no está vencido si TOTP ya está confirmado, aunque el margen haya pasado", () => {
    expect(
      totpEnrollmentOverdue({
        confirmed: true,
        graceUntil: "2000-01-01T00:00:00.000Z",
        now: new Date("2026-01-01T00:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("no está vencido si nunca se le fijó un margen (no es administrativo, o ya tenía TOTP)", () => {
    expect(totpEnrollmentOverdue({ confirmed: false, graceUntil: null })).toBe(false);
  });

  it("no está vencido todavía dentro del margen", () => {
    expect(
      totpEnrollmentOverdue({
        confirmed: false,
        graceUntil: "2026-12-20T00:00:00.000Z",
        now: new Date("2026-12-10T00:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("está vencido pasado el margen sin confirmar", () => {
    expect(
      totpEnrollmentOverdue({
        confirmed: false,
        graceUntil: "2026-12-01T00:00:00.000Z",
        now: new Date("2026-12-10T00:00:00.000Z"),
      }),
    ).toBe(true);
  });
});
