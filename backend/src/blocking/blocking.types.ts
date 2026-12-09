export type BlockingAssetType = "DOMAIN" | "IP";

export type BlockingRuleStatus =
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "SIMULATED"
  | "UNBLOCKING"
  | "UNBLOCKED";

export type BlockingAuditEvent =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "SIMULATED"
  | "ALLOWLIST_ADDED"
  | "ALLOWLIST_REMOVED"
  | "UNBLOCK_REQUESTED"
  | "UNBLOCKED"
  | "UNBLOCK_FAILED";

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
