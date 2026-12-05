/**
 * Módulo de retención y CRM (RET): segmentos, seguimientos, campañas, fidelización.
 * Por ahora: segmentos dinámicos y predefinidos (RET-01/RET-02, HU-069), seguimientos con sus
 * alertas (RET-03/RET-04, HU-070), campañas (RET-05, HU-071), puntos de fidelización
 * (RET-06, HU-072), membresías (RET-07, HU-073), encuestas de satisfacción (RET-08, HU-074) y
 * el tablero de retención (RET-09, HU-075) — con esto, la épica `RET` queda completa.
 */

export {
  type CampaignMetrics,
  type CampaignSummary,
  type CreateCampaignInput,
  campaignMetrics,
  createCampaign,
  listCampaigns,
  sendCampaign,
} from "./src/application/campaign.ts";
export {
  closeFollowUp,
  createFollowUp,
  type FollowUp,
  listAlerts,
  listFollowUps,
} from "./src/application/follow-up.ts";
export {
  applyLoyaltyRule,
  type CreateLoyaltyRuleInput,
  createLoyaltyRule,
  type LoyaltyMovement,
  type LoyaltyRuleSummary,
  listLoyaltyRules,
  loyaltyBalance,
  loyaltyMovements,
} from "./src/application/loyalty.ts";
export {
  type CreateMembershipTierInput,
  createMembershipTier,
  listMembershipTiers,
  type MembershipHistoryEntry,
  type MembershipStatus,
  type MembershipTierSummary,
  membershipHistory,
  membershipStatus,
  recalculateMembership,
} from "./src/application/membership.ts";
export {
  type AtRiskPatient,
  type Cohort,
  type RetentionDashboard,
  retentionDashboard,
  type VisitFrequency,
} from "./src/application/retention-dashboard.ts";
export {
  copySegment,
  createSegment,
  deactivateSegment,
  type EngagementContext,
  listSegments,
  type SegmentMember,
  type SegmentSummary,
  seedPredefinedSegments,
  segmentMembers,
  segmentPatientIds,
  updateSegment,
} from "./src/application/segment.ts";
export {
  respondSurvey,
  type SurveyResults,
  sendSatisfactionSurvey,
  surveyByAppointment,
  surveyResults,
} from "./src/application/survey.ts";
export {
  assertChannel,
  assertName,
  assertSendable,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_STATUSES,
  type CampaignChannel,
  type CampaignStatus,
} from "./src/domain/campaign.ts";
export {
  ALERT_KINDS,
  type Alert,
  type AlertKind,
  assertCanClose,
  assertNotClosed,
  assertType,
  FOLLOW_UP_TYPES,
  type FollowUpType,
} from "./src/domain/follow-up.ts";
export {
  assertRuleApplicable,
  assertSufficientBalance,
  LOYALTY_RULE_KINDS,
  type LoyaltyRule,
  type LoyaltyRuleKind,
} from "./src/domain/loyalty.ts";
export {
  assertMinPoints,
  assertTierName,
  type MembershipTier,
  pickTier,
} from "./src/domain/membership.ts";
export {
  assertCriteria,
  assertEditable,
  PREDEFINED_SEGMENTS,
  SEGMENT_FIELDS,
  SEGMENT_OPS,
  type SegmentCriterion,
  type SegmentField,
  type SegmentOp,
  type SegmentoPredefinido,
} from "./src/domain/segment.ts";
export { assertNotResponded, assertScore } from "./src/domain/survey.ts";
export { campaignRoutes } from "./src/interface/campaign-routes.ts";
export { followUpRoutes } from "./src/interface/follow-up-routes.ts";
export { loyaltyRoutes } from "./src/interface/loyalty-routes.ts";
export { membershipRoutes } from "./src/interface/membership-routes.ts";
export { retentionDashboardRoutes } from "./src/interface/retention-dashboard-routes.ts";
export { engagementRoutes } from "./src/interface/routes.ts";
export { surveyRoutes } from "./src/interface/survey-routes.ts";
