import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  acceptsRequests,
  assertCanEnable,
  assertSubdomain,
  canTransition,
  hostFor,
  isWritable,
  MODULE_CATALOG,
  moduleEntry,
} from "./tenant.ts";

const RESERVED = ["api", "app", "admin", "www"];

describe("subdominios", () => {
  it("acepta los válidos", () => {
    expect(() => assertSubdomain("demo", RESERVED)).not.toThrow();
    expect(() => assertSubdomain("clinica-1", RESERVED)).not.toThrow();
    expect(hostFor("demo", "aurea.app")).toBe("demo.aurea.app");
  });

  it("rechaza los inválidos y los reservados", () => {
    expect(() => assertSubdomain("De", RESERVED)).toThrow(DomainError);
    expect(() => assertSubdomain("-demo", RESERVED)).toThrow(DomainError);
    expect(() => assertSubdomain("a", RESERVED)).toThrow(DomainError);
    expect(() => assertSubdomain("api", RESERVED)).toThrow(/reservado/);
  });
});

describe("estados del negocio", () => {
  it("solo activo y solo-lectura atienden", () => {
    expect(acceptsRequests("active")).toBe(true);
    expect(acceptsRequests("read_only")).toBe(true);
    expect(acceptsRequests("suspended")).toBe(false);
    expect(acceptsRequests("closed")).toBe(false);
    expect(acceptsRequests("provisioning")).toBe(false);
    expect(isWritable("read_only")).toBe(false);
    expect(isWritable("active")).toBe(true);
  });

  it("valida transiciones", () => {
    expect(canTransition("provisioning", "active")).toBe(true);
    expect(canTransition("active", "suspended")).toBe(true);
    expect(canTransition("suspended", "active")).toBe(true);
    expect(canTransition("closed", "active")).toBe(false);
    expect(canTransition("provisioning", "suspended")).toBe(false);
  });

  it("cerrar pasa siempre por el período de gracia (HU-037/PLT-11)", () => {
    expect(acceptsRequests("closing")).toBe(true);
    expect(isWritable("closing")).toBe(true);
    expect(canTransition("active", "closed")).toBe(false);
    expect(canTransition("active", "closing")).toBe(true);
    expect(canTransition("closing", "closed")).toBe(true);
    expect(canTransition("closing", "active")).toBe(true);
    expect(canTransition("closing", "suspended")).toBe(false);
  });
});

describe("catálogo de módulos", () => {
  it("todos los módulos existen y sus dependencias también", () => {
    for (const entry of MODULE_CATALOG) {
      for (const dependency of entry.dependsOn) {
        expect(moduleEntry(dependency), `${entry.key} depende de ${dependency}`).toBeDefined();
      }
    }
  });

  it("activar un módulo sin dependencias falla con código estable", () => {
    expect(() => assertCanEnable("scheduling", ["org"])).toThrow(DomainError);
    try {
      assertCanEnable("scheduling", ["org"]);
    } catch (error) {
      expect((error as DomainError).code).toBe("PRECONDITION_FAILED");
      expect((error as DomainError).details?.missing).toEqual(["crm", "catalog"]);
    }
  });

  it("activar con dependencias satisfechas funciona", () => {
    expect(() => assertCanEnable("scheduling", ["crm", "catalog"])).not.toThrow();
    expect(() => assertCanEnable("platform", [])).not.toThrow();
  });

  it("un módulo inexistente se rechaza", () => {
    expect(() => assertCanEnable("inexistente", [])).toThrow(/no existe/);
  });
});
