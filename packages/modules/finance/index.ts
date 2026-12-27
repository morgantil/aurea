/**
 * Módulo de finanzas: libro mayor de partida doble, cuenta corriente y caja.
 */

export {
  applyPaymentToSales,
  openSalesFor,
  paymentDetail,
  receivablesAging,
  reversePayment,
} from "./src/application/collections.ts";
export {
  FakeFiscalProvider,
  fiscalInvoiceStatus,
  type FiscalInvoiceContext,
  type FiscalPort,
  getFiscalInvoiceForSale,
  issueFiscalInvoice,
  listFiscalInvoicesForPatient,
  setFiscalPort,
} from "./src/application/fiscal-invoice.ts";
export {
  accountStatement,
  cashSummary,
  chargeForSale,
  chargePenalty,
  checkInvariants,
  closeCashSession,
  disablePaymentMethodBranch,
  enablePaymentMethodBranch,
  ensureAccount,
  type FinanceContext,
  lastClosedCashSession,
  listPaymentMethodBranches,
  listPaymentMethodConfig,
  openCashSession,
  postJournal,
  refundPayment,
  registerPayment,
  setPaymentMethodCost,
} from "./src/application/ledger.ts";
export {
  type AgingBucket,
  type Allocation,
  agingBucket,
  agingReport,
  allocatePayment,
  daysBetween,
  type OpenSale,
  outstandingOf,
  receiptNumber,
} from "./src/domain/collections.ts";
export {
  assertBalanced,
  assertCashOpen,
  assertCloseAllowed,
  assertCostBps,
  type BalanceCheck,
  balanceOf,
  branchCashCode,
  type CashDifference,
  cashDifference,
  checkBalance,
  expectedCash,
  feeAccountCode,
  financialCost,
  isPaymentMethodAvailable,
  type JournalLineInput,
  patientAccountCode,
  REVENUE_CODE,
} from "./src/domain/ledger.ts";
export { collectionsRoutes } from "./src/interface/collections-routes.ts";
export { financeRoutes } from "./src/interface/routes.ts";
