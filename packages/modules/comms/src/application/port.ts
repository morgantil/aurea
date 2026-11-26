/**
 * Puerto de envío.
 *
 * El dominio no sabe si detrás hay SMTP, Twilio o WhatsApp. En desarrollo se usa `MemoryAdapter`,
 * que registra los envíos; en producción, el adaptador real (pendiente).
 */
export interface MessagePort {
  send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }>;
}

/** Adaptador de memoria: no envía nada, guarda lo que se habría enviado. */
export class MemoryAdapter implements MessagePort {
  public readonly sent: { channel: string; to: string; subject?: string; body: string }[] = [];

  async send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }> {
    this.sent.push(message);
    return { providerId: `mem-${this.sent.length}` };
  }
}

let instancia: MessagePort | undefined;

export function getMessagePort(): MessagePort {
  instancia ??= new MemoryAdapter();
  return instancia;
}

export function setMessagePort(port: MessagePort): void {
  instancia = port;
}
