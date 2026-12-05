/**
 * Módulo de retención y CRM (RET): segmentos, seguimientos, campañas, fidelización.
 * Por ahora: segmentos dinámicos y predefinidos (RET-01/RET-02, HU-069) y seguimientos con sus
 * alertas (RET-03/RET-04, HU-070).
 */

export {
  closeFollowUp,
  createFollowUp,
  type FollowUp,
  listAlerts,
  listFollowUps,
} from "./src/application/follow-up.ts";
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
  updateSegment,
} from "./src/application/segment.ts";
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
export { followUpRoutes } from "./src/interface/follow-up-routes.ts";
export { engagementRoutes } from "./src/interface/routes.ts";
