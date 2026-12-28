/**
 * Módulo de comunicación: plantillas, cola de mensajes y bitácora de entrega.
 */

export {
  type AutomationRuleSummary,
  createAutomationRule,
  listAutomationRules,
  runAutomations,
  setAutomationRuleActive,
} from "./src/application/automation.ts";
export { conversationThread, handleTwilioInboundMessage } from "./src/application/inbox.ts";
export {
  type CommsContext,
  cancelAppointmentReminders,
  changeTemplateStatus,
  countMessagesSent,
  createTemplate,
  dispatchDue,
  enqueueMessage,
  handleTwilioStatusCallback,
  listTemplates,
  messageHistory,
  messageTrail,
  patientMessages,
  purgeMessage,
  scheduleAppointmentReminder,
  updateTemplate,
} from "./src/application/message.ts";
export {
  getMessagePort,
  MemoryAdapter,
  type MessagePort,
  setMessagePort,
} from "./src/application/port.ts";
export {
  adjustForQuietHours,
  backoffMs,
  type Channel,
  inQuietHours,
  MAX_ATTEMPTS,
  type MessageKind,
  type MessageStatus,
  nextAttemptAt,
  type QuietHours,
  reminderTime,
  renderTemplate,
  type Suppression,
  shouldRetry,
  shouldSend,
} from "./src/domain/message.ts";
export { commsRoutes } from "./src/interface/routes.ts";
