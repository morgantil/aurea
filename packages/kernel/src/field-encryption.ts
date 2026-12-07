/**
 * Cifrado de campo genérico (generaliza `payments/credential-encryption.ts` para `RT-14`).
 *
 * AES-256-GCM: la clave nunca viaja en el repo (regla 10 de `AGENTS.md`), vive en la variable de
 * entorno que indique cada llamador (32 bytes en base64). El formato guardado es
 * `iv (12) + authTag (16) + texto cifrado`, todo en un solo valor base64. Sin versión de clave:
 * una sola clave por variable, sin rotación (decisión explícita, ver `HU-096`).
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DomainError } from "./result.ts";

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function claveDesdeEnv(envVar: string): Buffer {
  const cruda = process.env[envVar];
  if (!cruda) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      `falta ${envVar}: no se puede cifrar ni descifrar sin la clave`,
    );
  }
  const buffer = Buffer.from(cruda, "base64");
  if (buffer.length !== 32) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      `${envVar} debe ser una clave de 32 bytes codificada en base64`,
    );
  }
  return buffer;
}

export function encryptField(texto: string, envVar: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", claveDesdeEnv(envVar), iv);
  const cifrado = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, cifrado]).toString("base64");
}

export function decryptField(valor: string, envVar: string): string {
  const buffer = Buffer.from(valor, "base64");
  const iv = buffer.subarray(0, IV_LENGTH);
  const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const cifrado = buffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv("aes-256-gcm", claveDesdeEnv(envVar), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString("utf8");
}
