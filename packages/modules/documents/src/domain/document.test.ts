import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  canServe,
  checkUpload,
  linkExpiry,
  MAX_BYTES,
  MAX_BYTES_IMAGE,
  sanitizeFilename,
  storageKey,
} from "./document.ts";

describe("validación de subidas", () => {
  it("acepta los tipos permitidos", () => {
    const pdf = checkUpload({
      filename: "estudio.pdf",
      contentType: "application/pdf",
      sizeBytes: 1000,
    });
    expect(pdf.ok).toBe(true);
    expect(pdf.extension).toBe("pdf");

    const imagen = checkUpload({ filename: "foto.jpg", contentType: "image/jpeg", sizeBytes: 500 });
    expect(imagen.ok).toBe(true);
  });

  it("rechaza tipos fuera de la lista", () => {
    const exe = checkUpload({
      filename: "virus.exe",
      contentType: "application/x-msdownload",
      sizeBytes: 100,
    });
    expect(exe.ok).toBe(false);
    expect(exe.reason).toMatch(/no permitido/);

    const html = checkUpload({ filename: "x.html", contentType: "text/html", sizeBytes: 100 });
    expect(html.ok).toBe(false);
  });

  it("rechaza archivos vacíos", () => {
    expect(
      checkUpload({ filename: "a.pdf", contentType: "application/pdf", sizeBytes: 0 }).ok,
    ).toBe(false);
  });

  it("aplica topes distintos para imágenes y documentos", () => {
    const imagen = checkUpload({
      filename: "grande.png",
      contentType: "image/png",
      sizeBytes: MAX_BYTES_IMAGE + 1,
    });
    expect(imagen.ok).toBe(false);

    const pdf = checkUpload({
      filename: "grande.pdf",
      contentType: "application/pdf",
      sizeBytes: MAX_BYTES_IMAGE + 1,
    });
    expect(pdf.ok).toBe(true);

    const enorme = checkUpload({
      filename: "enorme.pdf",
      contentType: "application/pdf",
      sizeBytes: MAX_BYTES + 1,
    });
    expect(enorme.ok).toBe(false);
  });

  it("rechaza extensión que no corresponde al tipo", () => {
    const enganoso = checkUpload({
      filename: "foto.pdf",
      contentType: "image/jpeg",
      sizeBytes: 100,
    });
    expect(enganoso.ok).toBe(false);
    expect(enganoso.reason).toMatch(/no corresponde/);
  });

  it("acepta jpeg con extensión jpg o jpeg", () => {
    expect(checkUpload({ filename: "a.jpeg", contentType: "image/jpeg", sizeBytes: 10 }).ok).toBe(
      true,
    );
    expect(checkUpload({ filename: "a.jpg", contentType: "image/jpeg", sizeBytes: 10 }).ok).toBe(
      true,
    );
  });
});

describe("nombres", () => {
  it("quita rutas y caracteres peligrosos", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("carpeta\\archivo.pdf")).toBe("archivo.pdf");
    expect(sanitizeFilename("malo<script>.pdf")).toBe("malo_script_.pdf");
  });

  it("rechaza nombres vacíos o de navegación", () => {
    expect(sanitizeFilename("")).toBe("");
    expect(sanitizeFilename("..")).toBe("");
  });

  it("acota el largo", () => {
    expect(sanitizeFilename(`${"a".repeat(300)}.pdf`).length).toBeLessThanOrEqual(120);
  });
});

describe("claves y enlaces", () => {
  it("arma una clave por negocio y dueño", () => {
    expect(
      storageKey({
        tenantId: "t1",
        ownerType: "patient",
        ownerId: "p1",
        documentId: "d1",
        extension: "pdf",
      }),
    ).toBe("t1/patient/p1/d1.pdf");
  });

  it("el vencimiento del enlace está acotado", () => {
    const ahora = new Date("2026-06-01T00:00:00Z");
    expect(linkExpiry(300, ahora)).toBe("2026-06-01T00:05:00.000Z");
    // menos de 30 s se eleva a 30; más de una hora se baja a una hora
    expect(linkExpiry(1, ahora)).toBe("2026-06-01T00:00:30.000Z");
    expect(linkExpiry(99_999, ahora)).toBe("2026-06-01T01:00:00.000Z");
  });

  it("un archivo borrado no se sirve", () => {
    expect(canServe("stored")).toBe(true);
    expect(canServe("deleted")).toBe(false);
    expect(canServe("quarantined")).toBe(false);
  });

  it("los tipos permitidos son una lista cerrada", () => {
    expect(() =>
      checkUpload({ filename: "a.svg", contentType: "image/svg+xml", sizeBytes: 10 }),
    ).not.toThrow();
    // svg no está permitido: puede llevar scripts
    expect(checkUpload({ filename: "a.svg", contentType: "image/svg+xml", sizeBytes: 10 }).ok).toBe(
      false,
    );
    expect(DomainError).toBeDefined();
  });
});
