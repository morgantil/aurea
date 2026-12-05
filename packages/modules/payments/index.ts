/**
 * Módulo de pagos: pago del saldo con un proveedor externo (Mercado Pago), detrás de un puerto.
 *
 * Única superficie pública: nadie importa archivos internos de este módulo.
 */

export {
  deactivateGatewayCredential,
  type GatewayCredentialSummary,
  listGatewayCredentials,
  saveGatewayCredential,
} from "./src/application/credential.ts";
export {
  type DepositPolicySummary,
  deactivateDepositPolicy,
  listDepositPolicies,
  resolveDepositAmount,
  setDepositPolicy,
} from "./src/application/deposit-policy.ts";
export {
  createBalancePayment,
  createDepositPayment,
  expirePendingDeposits,
  handleMercadoPagoWebhook,
  type PaymentsContext,
  type ReconciliationGap,
  reconcilePayments,
  refundBalancePayment,
} from "./src/application/payment.ts";
export {
  getPaymentPort,
  MemoryAdapter,
  setPaymentAdapterFactory,
  setPaymentPort,
} from "./src/application/port.ts";
export {
  assertHasBalance,
  type PaymentPort,
  type ProviderPaymentSummary,
  type RefundResult,
} from "./src/domain/payment.ts";
export { paymentsRoutes } from "./src/interface/routes.ts";

export const MODULE_NAME = "payments" as const;
