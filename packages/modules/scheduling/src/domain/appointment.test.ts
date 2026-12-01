import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertAppointmentInput,
  assertBookable,
  assertTransition,
  canTransition,
  endsAt,
  findBlock,
  findConflict,
  freeSlots,
  isWithinHours,
  occupiesSlot,
} from "./appointment.ts";

const AHORA = new Date("2026-06-15T10:00:00Z");

describe("validación de turnos", () => {
  it("acepta un turno futuro", () => {
    expect(() =>
      assertAppointmentInput({ startsAt: "2026-06-16T12:00:00Z", durationMinutes: 60 }, AHORA),
    ).not.toThrow();
  });

  it("rechaza turnos en el pasado y duraciones inválidas", () => {
    expect(() =>
      assertAppointmentInput({ startsAt: "2026-06-01T12:00:00Z", durationMinutes: 60 }, AHORA),
    ).toThrow(/pasado/);
    expect(() =>
      assertAppointmentInput({ startsAt: "2026-06-16T12:00:00Z", durationMinutes: 0 }, AHORA),
    ).toThrow(/duración/);
    expect(() =>
      assertAppointmentInput({ startsAt: "no-es-fecha", durationMinutes: 60 }, AHORA),
    ).toThrow(DomainError);
  });

  it("calcula el fin del turno", () => {
    expect(endsAt("2026-06-16T12:00:00.000Z", 90)).toBe("2026-06-16T13:30:00.000Z");
  });
});

describe("estados del turno", () => {
  it("define transiciones válidas e inválidas", () => {
    expect(canTransition("scheduled", "confirmed")).toBe(true);
    expect(canTransition("scheduled", "in_room")).toBe(true);
    expect(canTransition("attended", "scheduled")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
    expect(() => assertTransition("attended", "cancelled")).toThrow(DomainError);
  });

  it("cancelar libera el horario", () => {
    expect(occupiesSlot("cancelled")).toBe(false);
    expect(occupiesSlot("scheduled")).toBe(true);
    expect(occupiesSlot("attended")).toBe(true);
  });
});

describe("superposición", () => {
  const ocupados = [
    {
      startsAt: "2026-06-16T12:00:00Z",
      endsAt: "2026-06-16T13:00:00Z",
      status: "scheduled" as const,
    },
  ];

  it("detecta solapamiento parcial y total", () => {
    expect(
      findConflict({ startsAt: "2026-06-16T12:30:00Z", endsAt: "2026-06-16T13:30:00Z" }, ocupados),
    ).toBeDefined();
    expect(
      findConflict({ startsAt: "2026-06-16T12:10:00Z", endsAt: "2026-06-16T12:20:00Z" }, ocupados),
    ).toBeDefined();
  });

  it("no considera conflicto un turno que termina justo antes", () => {
    expect(
      findConflict({ startsAt: "2026-06-16T13:00:00Z", endsAt: "2026-06-16T14:00:00Z" }, ocupados),
    ).toBeUndefined();
  });

  it("un turno cancelado no bloquea", () => {
    expect(
      findConflict({ startsAt: "2026-06-16T12:30:00Z", endsAt: "2026-06-16T13:30:00Z" }, [
        { ...ocupados[0]!, status: "cancelled" },
      ]),
    ).toBeUndefined();
  });
});

describe("huecos libres", () => {
  it("devuelve solo horarios donde entra la duración pedida", () => {
    const libres = freeSlots({
      dayStart: "2026-06-16T09:00:00Z",
      dayEnd: "2026-06-16T12:00:00Z",
      slotMinutes: 60,
      durationMinutes: 60,
      busy: [
        { startsAt: "2026-06-16T10:00:00Z", endsAt: "2026-06-16T11:00:00Z", status: "confirmed" },
      ],
    });
    expect(libres).toEqual(["2026-06-16T09:00:00.000Z", "2026-06-16T11:00:00.000Z"]);
  });

  it("sin huecos suficientes devuelve vacío", () => {
    const libres = freeSlots({
      dayStart: "2026-06-16T09:00:00Z",
      dayEnd: "2026-06-16T10:00:00Z",
      slotMinutes: 30,
      durationMinutes: 120,
      busy: [],
    });
    expect(libres).toEqual([]);
  });

  it("tampoco ofrece un hueco que caiga sobre un bloqueo", () => {
    const libres = freeSlots({
      dayStart: "2026-06-16T09:00:00Z",
      dayEnd: "2026-06-16T12:00:00Z",
      slotMinutes: 60,
      durationMinutes: 60,
      busy: [],
      blocked: [{ startsAt: "2026-06-16T10:00:00Z", endsAt: "2026-06-16T11:00:00Z" }],
    });
    expect(libres).toEqual(["2026-06-16T09:00:00.000Z", "2026-06-16T11:00:00.000Z"]);
  });
});

describe("bloqueos (AGE-18)", () => {
  const bloqueos = [{ startsAt: "2026-06-16T10:00:00Z", endsAt: "2026-06-16T12:00:00Z" }];

  it("detecta superposición total y parcial con un bloqueo", () => {
    expect(
      findBlock({ startsAt: "2026-06-16T10:30:00Z", endsAt: "2026-06-16T11:00:00Z" }, bloqueos),
    ).toBeDefined();
    expect(
      findBlock({ startsAt: "2026-06-16T09:30:00Z", endsAt: "2026-06-16T10:30:00Z" }, bloqueos),
    ).toBeDefined();
  });

  it("un turno que termina justo cuando empieza el bloqueo no superpone", () => {
    expect(
      findBlock({ startsAt: "2026-06-16T09:00:00Z", endsAt: "2026-06-16T10:00:00Z" }, bloqueos),
    ).toBeUndefined();
  });
});

describe("horario de atención (AGE-06)", () => {
  it("sin horario configurado, siempre está dentro de horario", () => {
    expect(
      isWithinHours(
        { startsAt: "2026-06-16T03:00:00Z", endsAt: "2026-06-16T04:00:00Z" },
        undefined,
      ),
    ).toBe(true);
  });

  it("rechaza fuera del rango configurado y acepta dentro", () => {
    const horario = { opensAt: "09:00", closesAt: "18:00" };
    expect(
      isWithinHours({ startsAt: "2026-06-16T08:00:00Z", endsAt: "2026-06-16T09:00:00Z" }, horario),
    ).toBe(false);
    expect(
      isWithinHours({ startsAt: "2026-06-16T10:00:00Z", endsAt: "2026-06-16T11:00:00Z" }, horario),
    ).toBe(true);
    expect(
      isWithinHours({ startsAt: "2026-06-16T17:30:00Z", endsAt: "2026-06-16T18:30:00Z" }, horario),
    ).toBe(false);
  });
});

describe("sobrecupo (AGE-19)", () => {
  const candidato = { startsAt: "2026-06-16T10:30:00Z", endsAt: "2026-06-16T11:00:00Z" };
  const conBloqueo = {
    blocks: [{ startsAt: "2026-06-16T10:00:00Z", endsAt: "2026-06-16T12:00:00Z" }],
    hours: undefined,
    holiday: false,
  };

  it("sin conflicto, se puede agendar sin pedir nada especial", () => {
    expect(() =>
      assertBookable(candidato, { blocks: [], hours: undefined, holiday: false }),
    ).not.toThrow();
  });

  it("con conflicto y sin permiso de sobrecupo, se rechaza", () => {
    expect(() => assertBookable(candidato, conBloqueo)).toThrow(/bloque/);
  });

  it("con conflicto, permiso pero sin motivo, se rechaza", () => {
    expect(() => assertBookable(candidato, conBloqueo, { allowOverbook: true })).toThrow(/motivo/);
  });

  it("con conflicto, permiso y motivo, se acepta", () => {
    expect(() =>
      assertBookable(candidato, conBloqueo, {
        allowOverbook: true,
        overbookReason: "pedido urgente",
      }),
    ).not.toThrow();
  });

  it("un feriado también exige sobrecupo", () => {
    expect(() =>
      assertBookable(candidato, { blocks: [], hours: undefined, holiday: true }),
    ).toThrow(/feriado/);
  });
});
