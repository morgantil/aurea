/**
 * Módulo de integraciones: calendario, pagos, mensajería y facturación fiscal detrás de puertos.
 */

export {
  chargeSale,
  connect,
  disconnect,
  handleWebhook,
  type IntegrationContext,
  issueFiscal,
  listConnections,
  sendWhatsApp,
  syncAppointment,
  syncHistory,
} from "./src/application/integration.ts";
export {
  type CalendarPort,
  FakeCalendar,
  FakeFiscal,
  FakeMessaging,
  FakePayments,
  type FiscalPort,
  getPorts,
  type MessagingPort,
  type PaymentsPort,
  type Ports,
  setPorts,
} from "./src/application/ports.ts";
export {
  assertConnectable,
  assertSignature,
  backoffMs,
  type CalendarEvent,
  canDisconnect,
  type ExternalOutcome,
  isRetryable,
  PROVIDERS,
  type ProviderKind,
  type ProviderSpec,
  providerSpec,
  toCalendarEvent,
} from "./src/domain/integration.ts";
export { integrationsRoutes } from "./src/interface/routes.ts";
