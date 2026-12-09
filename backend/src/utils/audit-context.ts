import { AsyncLocalStorage } from "node:async_hooks";

export interface AuditContext {
  requestId: string;
  actor: string;
}

const auditContext = new AsyncLocalStorage<AuditContext>();

export function runWithAuditContext<T>(
  context: AuditContext,
  callback: () => T,
): T {
  return auditContext.run(context, callback);
}

export function getAuditContext(): AuditContext | undefined {
  return auditContext.getStore();
}

export function setAuditActor(actor: string): void {
  const context = auditContext.getStore();

  if (context) {
    context.actor = actor;
  }
}