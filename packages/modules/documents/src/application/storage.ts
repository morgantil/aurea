/**
 * Puerto de almacenamiento.
 *
 * El dominio y los casos de uso no saben si detrás hay MinIO, S3 o el disco local. En desarrollo se
 * usa `LocalStorage`; en producción, el adaptador S3 (pendiente, ver `pendientes.md`).
 */
export interface StoragePort {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
  /** URL de descarga con vencimiento. */
  signedUrl(key: string, expiresSeconds: number): Promise<string>;
  /** Valida una firma de descarga emitida por `signedUrl` (DOC-06). */
  verify(key: string, exp: number, sig: string): boolean;
}

import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * Adaptador local: escribe en disco y firma la URL con HMAC.
 * Sirve para desarrollo y pruebas; no para producción, porque no reparte entre servidores.
 */
export class LocalStorage implements StoragePort {
  constructor(
    private readonly baseDir = process.env.FILES_DIR ?? ".data/files",
    private readonly secret = process.env.COOKIE_SECRET ?? "desarrollo-local",
    private readonly publicBase = process.env.FILES_PUBLIC_BASE ?? "/v1/documents/content",
  ) {}

  private ruta(key: string): string {
    const destino = resolve(join(this.baseDir, key));
    const raiz = resolve(this.baseDir);
    // contención: la clave no puede escapar del directorio base
    if (!destino.startsWith(raiz)) {
      throw new Error(`clave de almacenamiento fuera del directorio base: ${key}`);
    }
    return destino;
  }

  async put(key: string, bytes: Uint8Array, _contentType: string): Promise<void> {
    const destino = this.ruta(key);
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, bytes);
  }

  async get(key: string): Promise<Uint8Array> {
    const destino = this.ruta(key);
    if (!existsSync(destino)) throw new Error(`no existe el archivo ${key}`);
    return new Uint8Array(await readFile(destino));
  }

  async remove(key: string): Promise<void> {
    await rm(this.ruta(key), { force: true });
  }

  async signedUrl(key: string, expiresSeconds: number): Promise<string> {
    const vence = Math.floor(Date.now() / 1000) + Math.min(Math.max(expiresSeconds, 30), 3600);
    const firma = createHmac("sha256", this.secret)
      .update(`${key}:${vence}`)
      .digest("hex")
      .slice(0, 32);
    return `${this.publicBase}/${encodeURIComponent(key)}?exp=${vence}&sig=${firma}`;
  }

  /** Verifica una firma de descarga. */
  verify(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
    const esperada = createHmac("sha256", this.secret)
      .update(`${key}:${exp}`)
      .digest("hex")
      .slice(0, 32);
    return esperada === sig;
  }
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

let instancia: StoragePort | undefined;

export function getStorage(): StoragePort {
  instancia ??= new LocalStorage();
  return instancia;
}

export function setStorage(storage: StoragePort): void {
  instancia = storage;
}
