export type BlockingAssetType = "DOMAIN" | "IP";

export type BlockingRuleStatus =
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "SIMULATED"
  | "UNBLOCKING"
  | "UNBLOCKED";

export const BLOCKING_AUDIT_EVENTS = [
  "REQUESTED",
  "APPROVED",
  "REJECTED",
  "SIMULATED",
  "ALLOWLIST_ADDED",
  "ALLOWLIST_REMOVED",
  "UNBLOCK_REQUESTED",
  "UNBLOCKED",
  "UNBLOCK_FAILED",
  "AUTH_REJECTED",
  "PROVIDER_HEALTH_CHECKED",
  "PROVIDER_SETUP_COMPLETED",
  "PROVIDER_SETUP_FAILED",
  "PROVIDER_SYNC_STARTED",
  "PROVIDER_SYNC_COMPLETED",
  "PROVIDER_SYNC_FAILED",
  "PROVIDER_DRIFT_CHECKED",
  "PROVIDER_RECONCILIATION_STARTED",
  "PROVIDER_RECONCILIATION_COMPLETED",
  "PROVIDER_RECONCILIATION_FAILED",
  "UNBLOCK_RECOVERY_STARTED",
  "UNBLOCK_RECOVERY_COMPLETED",
  "UNBLOCK_RECOVERY_FAILED",

  "PROVIDER_OPERATION_STARTED",
  "PROVIDER_OPERATION_RETRY_SCHEDULED",
  "PROVIDER_OPERATION_COMPLETED",
  "PROVIDER_OPERATION_EXHAUSTED",
  "PROVIDER_OPERATION_MANUAL_RETRY",
  "PROVIDER_OPERATION_RECOVERED",
] as const;

export type BlockingAuditEvent = (typeof BLOCKING_AUDIT_EVENTS)[number];

export type BlockingAuditResult = "INFO" | "SUCCESS" | "FAILURE";

export type BlockingAuditResource =
  | "BLOCKING_RULE"
  | "INFRASTRUCTURE"
  | "ALLOWLIST"
  | "PROVIDER";

export interface BlockingSimulationInput {
  ruleId: string;
  assetType: BlockingAssetType;
  assetValue: string;
  reason: string;
}

export interface BlockingSimulationResult {
  provider: string;
  mode: "DRY_RUN";
  action: "BLOCK";
  accepted: boolean;
  message: string;
  simulatedAt: Date;
}

export interface BlockingProvider {
  name: string;

  simulate(input: BlockingSimulationInput): Promise<BlockingSimulationResult>;
}
