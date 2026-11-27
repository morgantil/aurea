/**
 * Puertos de integración y adaptadores simulados.
 *
 * En desarrollo no se llama a ningún proveedor: los adaptadores devuelven referencias ficticias y
 * registran lo que habrían hecho. Conectar el real es reemplazar el objeto, no tocar los casos de uso.
 */
import type { CalendarEvent } from "../domain/integration.ts";

export interface CalendarPort {
  upsertEvent(event: CalendarEvent, externalId?: string): Promise<{ externalId: string }>;
  removeEvent(externalId: string): Promise<void>;
}

export interface PaymentsPort {
  createCharge(input: {
    amountMinor: bigint;
    currency: string;
    description: string;
    reference: string;
  }): Promise<{ providerId: string; status: "approved" | "pending" | "rejected" }>;
}

export interface MessagingPort {
  sendTemplate(input: {
    to: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerId: string }>;
}

export interface FiscalPort {
  issueInvoice(input: {
    totalMinor: bigint;
    currency: string;
    customerTaxId: string;
    concept: string;
    reference: string;
  }): Promise<{ providerId: string; number: string; cae: string }>;
}

export class FakeCalendar implements CalendarPort {
  public readonly events: { externalId: string; event: CalendarEvent }[] = [];
  private seq = 0;

  async upsertEvent(event: CalendarEvent, externalId?: string): Promise<{ externalId: string }> {
    const id = externalId ?? `fake-cal-${++this.seq}`;
    this.events.push({ externalId: id, event });
    return { externalId: id };
  }

  async removeEvent(externalId: string): Promise<void> {
    const indice = this.events.findIndex((fila) => fila.externalId === externalId);
    if (indice >= 0) this.events.splice(indice, 1);
  }
}

export class FakePayments implements PaymentsPort {
  public readonly charges: { providerId: string; amountMinor: bigint; reference: string }[] = [];
  private seq = 0;

  async createCharge(input: {
    amountMinor: bigint;
    currency: string;
    description: string;
    reference: string;
  }): Promise<{ providerId: string; status: "approved" | "pending" | "rejected" }> {
    const providerId = `fake-pay-${++this.seq}`;
    this.charges.push({ providerId, amountMinor: input.amountMinor, reference: input.reference });
    return { providerId, status: "approved" };
  }
}

export class FakeMessaging implements MessagingPort {
  public readonly sent: { providerId: string; to: string; template: string }[] = [];
  private seq = 0;

  async sendTemplate(input: {
    to: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerId: string }> {
    const providerId = `fake-msg-${++this.seq}`;
    this.sent.push({ providerId, to: input.to, template: input.template });
    return { providerId };
  }
}

export class FakeFiscal implements FiscalPort {
  public readonly invoices: { providerId: string; number: string; totalMinor: bigint }[] = [];
  private seq = 0;

  async issueInvoice(input: {
    totalMinor: bigint;
    currency: string;
    customerTaxId: string;
    concept: string;
    reference: string;
  }): Promise<{ providerId: string; number: string; cae: string }> {
    const numero = String(++this.seq).padStart(8, "0");
    const providerId = `fake-fiscal-${numero}`;
    this.invoices.push({ providerId, number: numero, totalMinor: input.totalMinor });
    return { providerId, number: numero, cae: `CAE-${numero}` };
  }
}

export interface Ports {
  calendar: CalendarPort;
  payments: PaymentsPort;
  messaging: MessagingPort;
  fiscal: FiscalPort;
}

const porDefecto: Ports = {
  calendar: new FakeCalendar(),
  payments: new FakePayments(),
  messaging: new FakeMessaging(),
  fiscal: new FakeFiscal(),
};

let instancia: Ports = porDefecto;

export function getPorts(): Ports {
  return instancia;
}

export function setPorts(ports: Ports): void {
  instancia = ports;
}
