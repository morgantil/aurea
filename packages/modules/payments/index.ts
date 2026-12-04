/**
 * Módulo de pagos: pago del saldo con un proveedor externo (Mercado Pago), detrás de un puerto.
 *
 * Única superficie pública: nadie importa archivos internos de este módulo.
 */

export {
  createBalancePayment,
  handleMercadoPagoWebhook,
  type PaymentsContext,
} from "./src/application/payment.ts";
export { getPaymentPort, MemoryAdapter, setPaymentPort } from "./src/application/port.ts";
export { assertHasBalance, type PaymentPort } from "./src/domain/payment.ts";
export { paymentsRoutes } from "./src/interface/routes.ts";

export const MODULE_NAME = "payments" as const;
