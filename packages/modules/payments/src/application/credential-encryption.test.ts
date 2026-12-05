/**
 * Pruebas del cifrado de credenciales (COB-01, HU-062).
 */
import { DomainError } from "@aurea/kernel";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptCredential, encryptCredential } from "./credential-encryption.ts";

const CLAVE_DE_PRUEBA = Buffer.alloc(32, 7).toString("base64");
const ORIGINAL = process.env.CREDENTIALS_ENCRYPTION_KEY;

beforeEach(() => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = CLAVE_DE_PRUEBA;
});

afterEach(() => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = ORIGINAL;
});

describe("cifrado de credenciales", () => {
  it("cifra y descifra de vuelta al mismo valor", () => {
    const original = "APP_USR-token-secreto-de-mercado-pago";
    const cifrado = encryptCredential(original);
    expect(cifrado).not.toContain(original);
    expect(decryptCredential(cifrado)).toBe(original);
  });

  it("cada cifrado es distinto aunque el texto sea el mismo (IV aleatorio)", () => {
    const uno = encryptCredential("mismo-token");
    const otro = encryptCredential("mismo-token");
    expect(uno).not.toBe(otro);
    expect(decryptCredential(uno)).toBe("mismo-token");
    expect(decryptCredential(otro)).toBe("mismo-token");
  });

  it("sin la clave de cifrado, no se puede guardar un secreto", () => {
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    expect(() => encryptCredential("x")).toThrow(DomainError);
  });

  it("con una clave que no mide 32 bytes, se rechaza", () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.from("corta").toString("base64");
    expect(() => encryptCredential("x")).toThrow(DomainError);
  });

  it("descifrar con la clave equivocada falla en vez de devolver cualquier cosa", () => {
    const cifrado = encryptCredential("token-real");
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    expect(() => decryptCredential(cifrado)).toThrow();
  });
});
