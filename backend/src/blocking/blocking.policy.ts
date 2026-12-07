import type { BlockingAssetType } from "./blocking.types.js";

export interface BlockingPolicyInput {
  assetType: string;
  riskScore: number;
  confidence: number;
  level: string;
  decision: string;
  allowlisted: boolean;
}

export interface BlockingPolicyResult {
  allowed: boolean;
  code: string;
  reason: string;
}

export const BLOCKING_POLICY = {
  minimumRiskScore: 85,
  minimumConfidence: 0.7,
  allowedLevels: ["CRITICAL"],
  allowedDecisions: ["BLOCK_CANDIDATE"],
  allowedAssetTypes: ["DOMAIN", "IP"],
} as const;

export function evaluateBlockingPolicy(
  input: BlockingPolicyInput,
): BlockingPolicyResult {
  if (
    !BLOCKING_POLICY.allowedAssetTypes.includes(
      input.assetType as BlockingAssetType,
    )
  ) {
    return {
      allowed: false,
      code: "UNSUPPORTED_ASSET_TYPE",
      reason: "Only DOMAIN and IP assets can be blocked.",
    };
  }

  if (input.allowlisted) {
    return {
      allowed: false,
      code: "ASSET_ALLOWLISTED",
      reason: "The asset is protected by the blocking allowlist.",
    };
  }

  if (
    input.decision !== "BLOCK_CANDIDATE" ||
    !BLOCKING_POLICY.allowedDecisions.includes(
      input.decision as "BLOCK_CANDIDATE",
    )
  ) {
    return {
      allowed: false,
      code: "BLOCK_DECISION_NOT_ALLOWED",
      reason: "Risk Engine did not classify the asset as a block candidate.",
    };
  }

  if (!BLOCKING_POLICY.allowedLevels.includes(input.level as "CRITICAL")) {
    return {
      allowed: false,
      code: "INSUFFICIENT_RISK_LEVEL",
      reason: "Only CRITICAL assets can enter the blocking workflow.",
    };
  }

  if (
    !Number.isFinite(input.riskScore) ||
    input.riskScore < BLOCKING_POLICY.minimumRiskScore
  ) {
    return {
      allowed: false,
      code: "INSUFFICIENT_RISK_SCORE",
      reason: `Risk score must be at least ${BLOCKING_POLICY.minimumRiskScore}.`,
    };
  }

  if (
    !Number.isFinite(input.confidence) ||
    input.confidence < BLOCKING_POLICY.minimumConfidence
  ) {
    return {
      allowed: false,
      code: "INSUFFICIENT_CONFIDENCE",
      reason: `Confidence must be at least ${BLOCKING_POLICY.minimumConfidence}.`,
    };
  }

  return {
    allowed: true,
    code: "BLOCKING_ELIGIBLE",
    reason: "Asset passed the blocking policy.",
  };
}
