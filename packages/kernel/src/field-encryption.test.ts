/**
 * Pruebas del cifrado de campo genérico (RT-14, HU-096).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptField, encryptField } from "./field-encryption.ts";
import { DomainError } from "./result.ts";

const ENV_VAR = "FIELD_ENCRYPTION_TEST_KEY";
const CLAVE_DE_PRUEBA = Buffer.alloc(32, 7).toString("base64");
const ORIGINAL = process.env[ENV_VAR];

beforeEach(() => {
  process.env[ENV_VAR] = CLAVE_DE_PRUEBA;
});

afterEach(() => {
  process.env[ENV_VAR] = ORIGINAL;
});

describe("cifrado de campo genérico", () => {
  it("cifra y descifra de vuelta al mismo valor", () => {
    const original = JSON.stringify({ motivo: "control", alergias: "ninguna" });
    const cifrado = encryptField(original, ENV_VAR);
    expect(cifrado).not.toContain("motivo");
    expect(cifrado).not.toContain("alergias");
    expect(decryptField(cifrado, ENV_VAR)).toBe(original);
  });

  it("cada cifrado es distinto aunque el texto sea el mismo (IV aleatorio)", () => {
    const uno = encryptField("mismo-contenido", ENV_VAR);
    const otro = encryptField("mismo-contenido", ENV_VAR);
    expect(uno).not.toBe(otro);
    expect(decryptField(uno, ENV_VAR)).toBe("mismo-contenido");
    expect(decryptField(otro, ENV_VAR)).toBe("mismo-contenido");
  });

  it("dos variables de entorno distintas usan claves independientes", () => {
    process.env.FIELD_ENCRYPTION_TEST_KEY_B = Buffer.alloc(32, 9).toString("base64");
    const cifrado = encryptField("secreto", ENV_VAR);
    expect(() => decryptField(cifrado, "FIELD_ENCRYPTION_TEST_KEY_B")).toThrow();
    delete process.env.FIELD_ENCRYPTION_TEST_KEY_B;
  });

  it("sin la clave de cifrado, no se puede cifrar ni descifrar", () => {
    delete process.env[ENV_VAR];
    expect(() => encryptField("x", ENV_VAR)).toThrow(DomainError);
  });

  it("con una clave que no mide 32 bytes, se rechaza", () => {
    process.env[ENV_VAR] = Buffer.from("corta").toString("base64");
    expect(() => encryptField("x", ENV_VAR)).toThrow(DomainError);
  });

  it("descifrar con la clave equivocada falla en vez de devolver cualquier cosa", () => {
    const cifrado = encryptField("contenido-real", ENV_VAR);
    process.env[ENV_VAR] = Buffer.alloc(32, 3).toString("base64");
    expect(() => decryptField(cifrado, ENV_VAR)).toThrow();
  });
});
