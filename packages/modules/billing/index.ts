/**
 * Módulo de suscripciones: planes, límites, cambio prorrateado y facturación del SaaS.
 */

export {
  assertCanAdd,
  type BillingContext,
  changePlan,
  currentSubscription,
  issueInvoice,
  listInvoices,
  subscribe,
  usage,
  usageWithLimits,
} from "./src/application/subscription.ts";
export {
  assertWithinLimit,
  type Cycle,
  canOperate,
  checkLimit,
  daysBetween,
  GRACE_DAYS,
  isInTrial,
  LIMIT_METRICS,
  type LimitCheck,
  type LimitMetric,
  monthlyCycle,
  nextCycle,
  pastDueDeadline,
  proratedChange,
  type SubscriptionStatus,
  type UsageSnapshot,
} from "./src/domain/subscription.ts";
export { billingRoutes } from "./src/interface/routes.ts";
