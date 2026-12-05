/**
 * Cifrado de campo para credenciales de pasarela (`COB-01`, `HU-062`).
 *
 * AES-256-GCM: la clave nunca viaja en el repo (regla 10 de `AGENTS.md`), vive en
 * `CREDENTIALS_ENCRYPTION_KEY` (32 bytes en base64). El formato guardado es
 * `iv (12) + authTag (16) + texto cifrado`, todo en un solo valor base64.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DomainError } from "@aurea/kernel";

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function claveDeCifrado(): Buffer {
  const cruda = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!cruda) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "falta CREDENTIALS_ENCRYPTION_KEY: no se puede guardar una credencial sin cifrarla",
    );
  }
  const buffer = Buffer.from(cruda, "base64");
  if (buffer.length !== 32) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "CREDENTIALS_ENCRYPTION_KEY debe ser una clave de 32 bytes codificada en base64",
    );
  }
  return buffer;
}

export function encryptCredential(texto: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", claveDeCifrado(), iv);
  const cifrado = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, cifrado]).toString("base64");
}

export function decryptCredential(valor: string): string {
  const buffer = Buffer.from(valor, "base64");
  const iv = buffer.subarray(0, IV_LENGTH);
  const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const cifrado = buffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv("aes-256-gcm", claveDeCifrado(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString("utf8");
}
