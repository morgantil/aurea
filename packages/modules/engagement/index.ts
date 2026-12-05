/**
 * Módulo de retención y CRM (RET): segmentos, seguimientos, campañas, fidelización.
 * Por ahora: segmentos dinámicos y predefinidos (RET-01/RET-02, HU-069).
 */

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
export { engagementRoutes } from "./src/interface/routes.ts";
