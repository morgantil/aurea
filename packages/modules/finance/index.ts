/**
 * Módulo de finanzas: libro mayor de partida doble, cuenta corriente y caja.
 */

export {
  accountStatement,
  cashSummary,
  chargeForSale,
  checkInvariants,
  closeCashSession,
  ensureAccount,
  type FinanceContext,
  openCashSession,
  postJournal,
  registerPayment,
} from "./src/application/ledger.ts";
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
export { financeRoutes } from "./src/interface/routes.ts";
