import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { Types } from "mongoose";

import { Infrastructure } from "../models/infrastructure.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";

import { BlockingAllowlist } from "../models/blocking-allowlist.model.js";
import { BlockingRule } from "../models/blocking-rule.model.js";
import { BlockingAudit } from "../models/blocking-audit.model.js";

import { evaluateBlockingPolicy } from "../blocking/blocking.policy.js";
import { dryRunProvider } from "../blocking/providers/dry-run.provider.js";

import { CloudflareGatewayProvider } from "../blocking/providers/cloudflare-gateway.provider.js";

import type { ProviderRemovalResult } from "../blocking/providers/blocking-provider.types.js";

import { recordBlockingAudit } from "./blocking-audit.service.js";

import type {
  BlockingAssetType,
  BlockingAuditEvent,
} from "../blocking/blocking.types.js";

export class BlockingServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = "BLOCKING_ERROR",
  ) {
    super(message);
    this.name = "BlockingServiceError";
  }
}

function normalizeAssetValue(
  assetType: BlockingAssetType,
  value: string,
): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new BlockingServiceError(
      "Asset value is required.",
      400,
      "INVALID_ASSET_VALUE",
    );
  }

  if (assetType === "IP") {
    if (isIP(normalized) === 0) {
      throw new BlockingServiceError("Invalid IP address.", 400, "INVALID_IP");
    }

    return normalized.toLowerCase();
  }

  const domain = domainToASCII(normalized.toLowerCase().replace(/\.$/, ""));

  const validDomain =
    domain.length <= 253 &&
    domain.length > 0 &&
    domain
      .split(".")
      .every(
        (label) =>
          label.length > 0 &&
          label.length <= 63 &&
          /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
      );

  if (!validDomain) {
    throw new BlockingServiceError(
      "Invalid domain name.",
      400,
      "INVALID_DOMAIN",
    );
  }

  return domain;
}

function validateAssetType(value: unknown): BlockingAssetType {
  if (value !== "DOMAIN" && value !== "IP") {
    throw new BlockingServiceError(
      "Only DOMAIN and IP assets are supported.",
      400,
      "UNSUPPORTED_ASSET_TYPE",
    );
  }

  return value;
}

function validateObjectId(id: string): void {
  if (!Types.ObjectId.isValid(id)) {
    throw new BlockingServiceError("Invalid identifier.", 400, "INVALID_ID");
  }
}

async function writeAudit(input: {
  ruleId?: Types.ObjectId;
  infrastructureId?: Types.ObjectId;
  event: BlockingAuditEvent;
  details?: Record<string, unknown>;
}) {
  await recordBlockingAudit(input);
}
async function assertRuleStillEligible(rule: {
  infrastructureId: Types.ObjectId;
  riskAssessmentId: Types.ObjectId;
  assetType: BlockingAssetType;
  assetValue: string;
}) {
  const [infrastructure, assessment] = await Promise.all([
    Infrastructure.findById(rule.infrastructureId).lean(),

    RiskAssessment.findOne({
      infrastructureId: rule.infrastructureId,
    })
      .sort({ evaluatedAt: -1 })
      .lean(),
  ]);

  if (!infrastructure || !assessment) {
    throw new BlockingServiceError(
      "Infrastructure or risk assessment not found.",
      404,
      "ASSESSMENT_NOT_FOUND",
    );
  }

  if (assessment._id.toString() !== rule.riskAssessmentId.toString()) {
    throw new BlockingServiceError(
      "A newer risk assessment exists. Create a new blocking request.",
      409,
      "STALE_RISK_ASSESSMENT",
    );
  }

  const allowlisted = await BlockingAllowlist.exists({
    assetType: rule.assetType,
    assetValue: rule.assetValue,
  });

  const policy = evaluateBlockingPolicy({
    assetType: infrastructure.type,
    riskScore: assessment.riskScore,
    confidence: assessment.confidence,
    level: assessment.level,
    decision: assessment.decision,
    allowlisted: Boolean(allowlisted),
  });

  if (!policy.allowed) {
    throw new BlockingServiceError(policy.reason, 409, policy.code);
  }
}

export async function requestBlockingRule(input: {
  infrastructureId: string;
  reason: string;
}) {
  validateObjectId(input.infrastructureId);

  const reason = input.reason?.trim();

  if (!reason || reason.length < 8 || reason.length > 500) {
    throw new BlockingServiceError(
      "Reason must contain between 8 and 500 characters.",
      400,
      "INVALID_REASON",
    );
  }

  const infrastructure = await Infrastructure.findById(
    input.infrastructureId,
  ).lean();

  if (!infrastructure) {
    throw new BlockingServiceError(
      "Infrastructure not found.",
      404,
      "INFRASTRUCTURE_NOT_FOUND",
    );
  }

  const assetType = validateAssetType(infrastructure.type);

  const assetValue = normalizeAssetValue(assetType, infrastructure.value);

  const assessment = await RiskAssessment.findOne({
    infrastructureId: infrastructure._id,
  })
    .sort({ evaluatedAt: -1 })
    .lean();

  if (!assessment) {
    throw new BlockingServiceError(
      "Infrastructure has no risk assessment.",
      409,
      "RISK_ASSESSMENT_REQUIRED",
    );
  }

  const allowlisted = await BlockingAllowlist.exists({
    assetType,
    assetValue,
  });

  const policy = evaluateBlockingPolicy({
    assetType,
    riskScore: assessment.riskScore,
    confidence: assessment.confidence,
    level: assessment.level,
    decision: assessment.decision,
    allowlisted: Boolean(allowlisted),
  });

  if (!policy.allowed) {
    throw new BlockingServiceError(policy.reason, 409, policy.code);
  }

  const existingRule = await BlockingRule.findOne({
    riskAssessmentId: assessment._id,
  });

  if (existingRule) {
    return existingRule;
  }

  const rule = await BlockingRule.create({
    infrastructureId: infrastructure._id,
    riskAssessmentId: assessment._id,

    assetType,
    assetValue,

    reason,

    riskScore: assessment.riskScore,
    confidence: assessment.confidence,
    riskLevel: assessment.level,

    status: "PENDING_APPROVAL",
    mode: "DRY_RUN",
    requestedAt: new Date(),
  });

  await writeAudit({
    ruleId: rule._id,
    infrastructureId: infrastructure._id,
    event: "REQUESTED",
    details: {
      assetType,
      assetValue,
      riskScore: assessment.riskScore,
      confidence: assessment.confidence,
    },
  });

  return rule;
}

export async function approveBlockingRule(ruleId: string) {
  validateObjectId(ruleId);

  const rule = await BlockingRule.findById(ruleId);

  if (!rule) {
    throw new BlockingServiceError(
      "Blocking rule not found.",
      404,
      "RULE_NOT_FOUND",
    );
  }

  if (rule.status !== "PENDING_APPROVAL") {
    throw new BlockingServiceError(
      "Only pending rules can be approved.",
      409,
      "INVALID_RULE_STATUS",
    );
  }

  await assertRuleStillEligible(rule);

  const approved = await BlockingRule.findOneAndUpdate(
    {
      _id: ruleId,
      status: "PENDING_APPROVAL",
    },
    {
      $set: {
        status: "APPROVED",
        reviewedAt: new Date(),
        approvedBy: "api-client",
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!approved) {
    throw new BlockingServiceError(
      "Rule could not be approved.",
      409,
      "APPROVAL_CONFLICT",
    );
  }

  await writeAudit({
    ruleId: approved._id,
    infrastructureId: approved.infrastructureId,
    event: "APPROVED",
  });

  return approved;
}

export async function rejectBlockingRule(
  ruleId: string,
  rejectionReason: string,
) {
  validateObjectId(ruleId);

  const reason = rejectionReason?.trim();

  if (!reason || reason.length < 3 || reason.length > 500) {
    throw new BlockingServiceError(
      "Rejection reason must contain between 3 and 500 characters.",
      400,
      "INVALID_REJECTION_REASON",
    );
  }

  const rejected = await BlockingRule.findOneAndUpdate(
    {
      _id: ruleId,
      status: "PENDING_APPROVAL",
    },
    {
      $set: {
        status: "REJECTED",
        reviewedAt: new Date(),
        rejectionReason: reason,
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!rejected) {
    throw new BlockingServiceError(
      "Pending blocking rule not found.",
      404,
      "RULE_NOT_FOUND",
    );
  }

  await writeAudit({
    ruleId: rejected._id,
    infrastructureId: rejected.infrastructureId,
    event: "REJECTED",
    details: { rejectionReason: reason },
  });

  return rejected;
}

export async function simulateBlockingRule(ruleId: string) {
  validateObjectId(ruleId);

  const rule = await BlockingRule.findById(ruleId);

  if (!rule) {
    throw new BlockingServiceError(
      "Blocking rule not found.",
      404,
      "RULE_NOT_FOUND",
    );
  }

  if (rule.status !== "APPROVED") {
    throw new BlockingServiceError(
      "Only approved rules can be simulated.",
      409,
      "RULE_NOT_APPROVED",
    );
  }

  await assertRuleStillEligible(rule);

  const providerResult = await dryRunProvider.simulate({
    ruleId: rule._id.toString(),
    assetType: rule.assetType,
    assetValue: rule.assetValue,
    reason: rule.reason,
  });

  const simulated = await BlockingRule.findOneAndUpdate(
    {
      _id: ruleId,
      status: "APPROVED",
    },
    {
      $set: {
        status: "SIMULATED",
        simulatedAt: providerResult.simulatedAt,
        providerResult,
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!simulated) {
    throw new BlockingServiceError(
      "Rule simulation could not be recorded.",
      409,
      "SIMULATION_CONFLICT",
    );
  }

  await writeAudit({
    ruleId: simulated._id,
    infrastructureId: simulated.infrastructureId,
    event: "SIMULATED",
    details: providerResult as unknown as Record<string, unknown>,
  });

  return simulated;
}

export async function listBlockingRules(status?: string) {
  const filter: Record<string, unknown> = {};

  if (status) {
    const allowedStatuses = [
      "PENDING_APPROVAL",
      "APPROVED",
      "REJECTED",
      "SIMULATED",
      "UNBLOCKING",
      "UNBLOCKED",
    ];

    if (!allowedStatuses.includes(status)) {
      throw new BlockingServiceError(
        "Invalid blocking rule status.",
        400,
        "INVALID_STATUS",
      );
    }

    filter.status = status;
  }

  return BlockingRule.find(filter)
    .populate("infrastructureId", "type value")
    .populate(
      "riskAssessmentId",
      "riskScore confidence level decision evaluatedAt",
    )
    .sort({ requestedAt: -1 })
    .limit(100)
    .lean();
}

export async function listAllowlistEntries() {
  return BlockingAllowlist.find().sort({ createdAt: -1 }).lean();
}

export async function addAllowlistEntry(input: {
  assetType: unknown;
  assetValue: string;
  reason: string;
}) {
  const assetType = validateAssetType(input.assetType);
  const assetValue = normalizeAssetValue(assetType, input.assetValue);
  const reason = input.reason?.trim();

  if (!reason || reason.length < 5 || reason.length > 500) {
    throw new BlockingServiceError(
      "Allowlist reason must contain between 5 and 500 characters.",
      400,
      "INVALID_ALLOWLIST_REASON",
    );
  }

  const entry = await BlockingAllowlist.create({
    assetType,
    assetValue,
    reason,
    createdBy: "api-client",
  });

  await writeAudit({
    event: "ALLOWLIST_ADDED",
    details: {
      assetType,
      assetValue,
      reason,
    },
  });

  return entry;
}

export async function removeAllowlistEntry(id: string) {
  validateObjectId(id);

  const entry = await BlockingAllowlist.findById(id);

  if (!entry) {
    throw new BlockingServiceError(
      "Allowlist entry not found.",
      404,
      "ALLOWLIST_ENTRY_NOT_FOUND",
    );
  }

  await writeAudit({
    event: "ALLOWLIST_REMOVED",
    details: {
      assetType: entry.assetType,
      assetValue: entry.assetValue,
      reason: entry.reason,
    },
  });

  await entry.deleteOne();

  return entry;
}

export async function listBlockingAudit(ruleId?: string) {
  const filter: Record<string, unknown> = {};

  if (ruleId) {
    validateObjectId(ruleId);
    filter.ruleId = ruleId;
  }

  return BlockingAudit.find(filter)
    .populate("ruleId")
    .populate("infrastructureId", "type value")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
}

export async function unblockBlockingRule(
  ruleId: string,
  unblockingReason: string,
) {
  validateObjectId(ruleId);

  const reason = unblockingReason?.trim();

  if (!reason || reason.length < 8 || reason.length > 500) {
    throw new BlockingServiceError(
      "Unblocking reason must contain between 8 and 500 characters.",
      400,
      "INVALID_UNBLOCK_REASON",
    );
  }

  const rule = await BlockingRule.findById(ruleId);

  if (!rule) {
    throw new BlockingServiceError(
      "Blocking rule not found.",
      404,
      "RULE_NOT_FOUND",
    );
  }

  if (rule.status !== "APPROVED") {
    throw new BlockingServiceError(
      "Only approved rules can be withdrawn.",
      409,
      "INVALID_RULE_STATUS",
    );
  }

  // Claim atômico: impede duas retiradas simultâneas da mesma regra.
  const claimed = await BlockingRule.findOneAndUpdate(
    {
      _id: ruleId,
      status: "APPROVED",
    },
    {
      $set: {
        status: "UNBLOCKING",
        unblockingReason: reason,
        unblockedBy: "api-client",
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!claimed) {
    throw new BlockingServiceError(
      "Rule is already being processed or is no longer approved.",
      409,
      "UNBLOCK_CONFLICT",
    );
  }

  try {
    await writeAudit({
      ruleId: claimed._id,
      infrastructureId: claimed.infrastructureId,
      event: "UNBLOCK_REQUESTED",
      details: { reason },
    });
  } catch (error) {
    await BlockingRule.findOneAndUpdate(
      { _id: claimed._id, status: "UNBLOCKING" },
      {
        $set: { status: "APPROVED" },
        $unset: {
          unblockingReason: 1,
          unblockedBy: 1,
        },
      },
    );

    throw error;
  }

  let providerResult: ProviderRemovalResult;

  try {
    // Não retirar o indicador se outra regra aprovada ainda depender dele.
    const anotherActiveRule = await BlockingRule.exists({
      _id: { $ne: claimed._id },
      assetType: claimed.assetType,
      assetValue: claimed.assetValue,
      status: { $in: ["APPROVED", "UNBLOCKING"] },
    });

    if (anotherActiveRule) {
      providerResult = {
        provider: "cloudflare-gateway",
        assetType: claimed.assetType,
        assetValue: claimed.assetValue,
        removed: false,
        message:
          "Indicator retained because another active rule references this asset.",
        removedAt: new Date(),
      };
    } else {
      const provider = CloudflareGatewayProvider.fromEnv();

      providerResult = await provider.removeIndicator(
        claimed.assetType,
        claimed.assetValue,
      );
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown provider error";

    await BlockingRule.findOneAndUpdate(
      { _id: claimed._id, status: "UNBLOCKING" },
      {
        $set: { status: "APPROVED" },
        $unset: {
          unblockingReason: 1,
          unblockedBy: 1,
        },
      },
    );

    await writeAudit({
      ruleId: claimed._id,
      infrastructureId: claimed.infrastructureId,
      event: "UNBLOCK_FAILED",
      details: {
        reason,
        error: message,
      },
    });

    throw new BlockingServiceError(
      `Cloudflare withdrawal failed: ${message}`,
      502,
      "PROVIDER_UNBLOCK_FAILED",
    );
  }

  const completed = await BlockingRule.findOneAndUpdate(
    {
      _id: claimed._id,
      status: "UNBLOCKING",
    },
    {
      $set: {
        status: "UNBLOCKED",
        unblockedAt: new Date(),
        providerRemovalResult: providerResult,
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!completed) {
    // O estado permanece UNBLOCKING para reconciliação.
    await writeAudit({
      ruleId: claimed._id,
      infrastructureId: claimed.infrastructureId,
      event: "UNBLOCK_FAILED",
      details: {
        reason,
        phase: "DATABASE_RECONCILIATION",
        providerResult,
      },
    });

    throw new BlockingServiceError(
      "Provider operation completed, but rule state needs reconciliation.",
      409,
      "UNBLOCK_RECONCILIATION_REQUIRED",
    );
  }

  await writeAudit({
    ruleId: completed._id,
    infrastructureId: completed.infrastructureId,
    event: "UNBLOCKED",
    details: {
      reason,
      providerResult,
    },
  });

  return completed;
}

export async function recoverUnblockingRule(ruleId: string) {
  validateObjectId(ruleId);

  const rule = await BlockingRule.findById(ruleId);

  if (!rule) {
    throw new BlockingServiceError(
      "Blocking rule not found.",
      404,
      "RULE_NOT_FOUND",
    );
  }

  if (rule.status !== "UNBLOCKING") {
    throw new BlockingServiceError(
      "Only interrupted UNBLOCKING rules can be recovered.",
      409,
      "INVALID_RECOVERY_STATUS",
    );
  }

  const reason = rule.unblockingReason;

  if (!reason) {
    throw new BlockingServiceError(
      "Original unblocking reason is missing.",
      409,
      "RECOVERY_CONTEXT_MISSING",
    );
  }

  await writeAudit({
    ruleId: rule._id,
    infrastructureId: rule.infrastructureId,
    event: "UNBLOCK_RECOVERY_STARTED",
    details: { reason },
  });

  try {
    const anotherActiveRule = await BlockingRule.exists({
      _id: { $ne: rule._id },
      assetType: rule.assetType,
      assetValue: rule.assetValue,
      status: { $in: ["APPROVED", "UNBLOCKING"] },
    });

    let providerResult: ProviderRemovalResult;

    if (anotherActiveRule) {
      providerResult = {
        provider: "cloudflare-gateway",
        assetType: rule.assetType,
        assetValue: rule.assetValue,
        removed: false,
        message:
          "Indicator retained because another active rule references this asset.",
        removedAt: new Date(),
      };
    } else {
      const provider = CloudflareGatewayProvider.fromEnv();

      // Idempotente: se o item já tiver sido removido,
      // removeIndicator confirma que ele não está mais presente.
      providerResult = await provider.removeIndicator(
        rule.assetType,
        rule.assetValue,
      );
    }

    const completed = await BlockingRule.findOneAndUpdate(
      {
        _id: rule._id,
        status: "UNBLOCKING",
      },
      {
        $set: {
          status: "UNBLOCKED",
          unblockedAt: new Date(),
          unblockedBy: rule.unblockedBy ?? "blocking-admin",
          providerRemovalResult: providerResult,
        },
      },
      {
        returnDocument: "after",
      },
    );

    if (!completed) {
      throw new BlockingServiceError(
        "Recovery result could not be persisted.",
        409,
        "RECOVERY_COMMIT_FAILED",
      );
    }

    await writeAudit({
      ruleId: completed._id,
      infrastructureId: completed.infrastructureId,
      event: "UNBLOCK_RECOVERY_COMPLETED",
      details: {
        reason,
        providerResult,
      },
    });

    return completed;
  } catch (error) {
    await writeAudit({
      ruleId: rule._id,
      infrastructureId: rule.infrastructureId,
      event: "UNBLOCK_RECOVERY_FAILED",
      details: {
        reason,
        error:
          error instanceof Error ? error.message : "Unknown recovery error",
      },
    });

    // Não muda para APPROVED nem apaga o contexto.
    // A operação permanece recuperável.
    throw error;
  }
}
