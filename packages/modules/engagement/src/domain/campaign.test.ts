import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { assertChannel, assertName, assertSendable } from "./campaign.ts";

describe("assertChannel", () => {
  it("acepta los tres canales de campaña", () => {
    expect(() => assertChannel("email")).not.toThrow();
    expect(() => assertChannel("sms")).not.toThrow();
    expect(() => assertChannel("whatsapp")).not.toThrow();
  });

  it("rechaza un canal que comms admite pero una campaña no, como 'internal'", () => {
    expect(() => assertChannel("internal")).toThrow(DomainError);
  });

  it("rechaza un canal inventado", () => {
    expect(() => assertChannel("fax")).toThrow(DomainError);
  });
});

describe("assertName", () => {
  it("rechaza un nombre vacío o solo espacios", () => {
    expect(() => assertName("")).toThrow(DomainError);
    expect(() => assertName("   ")).toThrow(DomainError);
  });

  it("acepta un nombre con contenido", () => {
    expect(() => assertName("Reactivación de octubre")).not.toThrow();
  });
});

describe("assertSendable", () => {
  it("permite enviar desde draft", () => {
    expect(() => assertSendable("draft")).not.toThrow();
  });

  it("rechaza enviar una campaña que ya está enviando o ya se envió", () => {
    expect(() => assertSendable("sending")).toThrow(DomainError);
    expect(() => assertSendable("sent")).toThrow(DomainError);
  });
});
