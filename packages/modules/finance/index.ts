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
  accountStatement,
  cashSummary,
  chargeForSale,
  chargePenalty,
  checkInvariants,
  closeCashSession,
  ensureAccount,
  type FinanceContext,
  openCashSession,
  postJournal,
  refundPayment,
  registerPayment,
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
  type BalanceCheck,
  balanceOf,
  branchCashCode,
  type CashDifference,
  cashDifference,
  checkBalance,
  expectedCash,
  type JournalLineInput,
  patientAccountCode,
  REVENUE_CODE,
} from "./src/domain/ledger.ts";
export { collectionsRoutes } from "./src/interface/collections-routes.ts";
export { financeRoutes } from "./src/interface/routes.ts";
