/**
 * Adaptador real: SendGrid, API de envío (`POST /v3/mail/send`).
 *
 * Solo atiende el canal `email` — es lo único para lo que existe, igual que `TwilioAdapter` solo
 * atiende `whatsapp`/`sms` (ver supuestos de `HU-064`).
 */
import type { MessagePort } from "./port.ts";

const BASE_URL = "https://api.sendgrid.com/v3";

export class SendGridAdapter implements MessagePort {
  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
  ) {}

  async send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }> {
    if (message.channel !== "email") {
      throw new Error(`no existe un adaptador de SendGrid para el canal "${message.channel}"`);
    }

    const respuesta = await fetch(`${BASE_URL}/mail/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: this.fromEmail },
        subject: message.subject ?? "",
        content: [{ type: "text/plain", value: message.body }],
      }),
    });

    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      throw new Error(`sendgrid rechazó el envío: ${respuesta.status} ${detalle}`);
    }

    // el 202 de éxito no trae cuerpo: el id del envío viaja en el encabezado.
    return { providerId: respuesta.headers.get("x-message-id") ?? "" };
  }
}
