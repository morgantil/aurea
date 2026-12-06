/**
 * Módulo copiloto: consultas cerradas sobre datos reales, redactadas por un modelo opcional.
 */

export {
  type Answer,
  ask,
  type CopilotContext,
  conversation,
  countQueries,
} from "./src/application/copilot.ts";
export { DeterministicModel, getModel, setModel } from "./src/application/port.ts";
export {
  assertAllowedQuestion,
  assertGrounded,
  classify,
  INTENTS,
  type Intent,
  type IntentMatch,
  type ModelPayload,
  type ModelPort,
  refusal,
  renderFacts,
} from "./src/domain/copilot.ts";
export { copilotRoutes } from "./src/interface/routes.ts";
