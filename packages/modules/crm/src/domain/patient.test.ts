import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertMergeable,
  assertPatientInput,
  canBook,
  canContact,
  findDuplicates,
  nameKey,
  normalizeDocument,
  normalizeEmail,
  normalizePhone,
} from "./patient.ts";

describe("alta de cliente", () => {
  it("exige nombre y apellido", () => {
    expect(() => assertPatientInput({ fullName: "Ana Gómez" })).not.toThrow();
    expect(() => assertPatientInput({ fullName: "Ana" })).toThrow(/apellido/);
    expect(() => assertPatientInput({ fullName: "  " })).toThrow(DomainError);
  });

  it("rechaza fecha futura y correo inválido", () => {
    expect(() => assertPatientInput({ fullName: "Ana Gómez", birthDate: "2999-01-01" })).toThrow(
      /futura/,
    );
    expect(() => assertPatientInput({ fullName: "Ana Gómez", birthDate: "no-es-fecha" })).toThrow(
      DomainError,
    );
    expect(() => assertPatientInput({ fullName: "Ana Gómez", email: "sin-arroba" })).toThrow(
      /correo/,
    );
  });
});

describe("normalización", () => {
  it("compara teléfonos por los últimos diez dígitos", () => {
    expect(normalizePhone("+54 9 11 4000-1001")).toBe("1140001001");
    expect(normalizePhone("1140001001")).toBe("1140001001");
    expect(normalizePhone("123")).toBeUndefined();
  });

  it("normaliza documento, correo y nombre", () => {
    expect(normalizeDocument("30.111.222")).toBe("30111222");
    expect(normalizeEmail("  Ana.Gomez@Ejemplo.TEST ")).toBe("ana.gomez@ejemplo.test");
    expect(nameKey("  Ana   GÓMEZ ")).toBe("ana gomez");
  });
});

describe("duplicados", () => {
  const candidatos = [
    { id: "p1", fullName: "Ana Gómez", document: "30111222", phone: null, email: null },
    { id: "p2", fullName: "Bruno Pérez", document: null, phone: "1140001002", email: null },
    { id: "p3", fullName: "Carla Ruiz", document: null, phone: null, email: "carla@ejemplo.test" },
    { id: "p4", fullName: "Ana Gomez", document: null, phone: null, email: null },
  ];

  it("detecta por documento, teléfono, correo y nombre", () => {
    expect(findDuplicates({ fullName: "Otra", document: "30.111.222" }, candidatos)).toEqual([
      { id: "p1", motivo: "documento", confianza: "alta" },
    ]);
    expect(findDuplicates({ fullName: "Otro", phone: "+54 9 11 4000-1002" }, candidatos)).toEqual([
      { id: "p2", motivo: "telefono", confianza: "alta" },
    ]);
    expect(findDuplicates({ fullName: "Otra", email: "CARLA@ejemplo.test" }, candidatos)).toEqual([
      { id: "p3", motivo: "correo", confianza: "media" },
    ]);
    const porNombre = findDuplicates({ fullName: "ana gomez" }, candidatos).map((m) => m.id);
    expect(porNombre).toContain("p4");
  });

  it("no inventa coincidencias", () => {
    expect(findDuplicates({ fullName: "Zoe Ríos", document: "99999999" }, candidatos)).toEqual([]);
  });
});

describe("comunicación y turnos", () => {
  it("sin consentimiento no hay comunicación comercial", () => {
    expect(canContact("active", {}, "marketing")).toEqual({
      allowed: false,
      reason: "sin consentimiento para marketing",
    });
    expect(canContact("active", { marketing: true }, "marketing")).toEqual({ allowed: true });
  });

  it("la transaccional se permite aunque no haya consentimiento", () => {
    expect(canContact("active", {}, "transactional")).toEqual({ allowed: true });
  });

  it("quien pidió no ser contactado no recibe nada", () => {
    expect(canContact("do_not_contact", { marketing: true }, "marketing")).toEqual({
      allowed: false,
      reason: "el cliente pidió no ser contactado",
    });
    expect(canContact("do_not_contact", {}, "transactional").allowed).toBe(false);
  });

  it("un cliente fallecido o en legales no admite turnos nuevos", () => {
    expect(canBook("active")).toBe(true);
    expect(canBook("inactive")).toBe(true);
    expect(canBook("deceased")).toBe(false);
    expect(canBook("legal")).toBe(false);
  });

  it("disconforme es un estado distinto de baja comercial (CLI-06)", () => {
    expect(canBook("dissatisfied")).toBe(false);
    expect(canContact("dissatisfied", {}, "transactional").allowed).toBe(true);
  });
});

describe("fusión de duplicados (CLI-04)", () => {
  it("no se puede fusionar un cliente consigo mismo", () => {
    expect(() =>
      assertMergeable({
        primaryId: "a",
        secondaryId: "a",
        primaryAliasOf: null,
        secondaryAliasOf: null,
      }),
    ).toThrow(/consigo mismo/);
  });

  it("no se puede fusionar contra un alias", () => {
    expect(() =>
      assertMergeable({
        primaryId: "a",
        secondaryId: "b",
        primaryAliasOf: "c",
        secondaryAliasOf: null,
      }),
    ).toThrow(DomainError);
  });

  it("no se puede fusionar un secundario que ya es alias", () => {
    expect(() =>
      assertMergeable({
        primaryId: "a",
        secondaryId: "b",
        primaryAliasOf: null,
        secondaryAliasOf: "c",
      }),
    ).toThrow(DomainError);
  });

  it("dos clientes distintos, sin alias previo, se pueden fusionar", () => {
    expect(() =>
      assertMergeable({
        primaryId: "a",
        secondaryId: "b",
        primaryAliasOf: null,
        secondaryAliasOf: null,
      }),
    ).not.toThrow();
  });
});
