import { randomUUID } from "node:crypto";
import { Types } from "mongoose";

import { BlockingRule } from "../models/blocking-rule.model.js";

import { BlockingProviderOperation } from "../models/blocking-provider-operation.model.js";

import {
  CloudflareGatewayProvider,
  CloudflareApiError,
  isRetryableCloudflareStatus,
} from "../blocking/providers/cloudflare-gateway.provider.js";

import { recordBlockingAudit } from "./blocking-audit.service.js";

import { getAuditContext } from "../utils/audit-context.js";

import type {
  BlockingAuditEvent,
  BlockingAuditResult,
} from "../blocking/blocking.types.js";

import type { BlockingIndicator } from "../blocking/providers/blocking-provider.types.js";

const MAX_ATTEMPTS = 5;
const LEASE_DURATION_MS = 10 * 60 * 1000;

const BASE_RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60 * 1000;

export class BlockingProviderOperationError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
    public readonly code = "PROVIDER_OPERATION_ERROR",
  ) {
    super(message);
    this.name = "BlockingProviderOperationError";
  }
}

export function calculateOperationRetryDelayMs(
  attempt: number,
  retryAfterMs = 0,
): number {
  const exponent = Math.max(0, Math.min(attempt - 1, 10));

  const exponentialDelay = Math.min(
    MAX_RETRY_DELAY_MS,
    BASE_RETRY_DELAY_MS * 2 ** exponent,
  );

  return Math.max(exponentialDelay, retryAfterMs);
}

function getErrorMessage(error: unknown): string {
  return (
    error instanceof Error ? error.message : "Unknown provider operation error"
  ).slice(0, 2000);
}

function isTransientError(error: unknown): boolean {
  if (error instanceof CloudflareApiError) {
    return isRetryableCloudflareStatus(error.statusCode);
  }

  // Falhas de rede, timeout e interrupção de conexão.
  return true;
}

async function auditOperation(input: {
  event: BlockingAuditEvent;
  result: BlockingAuditResult;
  operationId: string;
  attemptCount?: number;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await recordBlockingAudit({
      event: input.event,
      result: input.result,
      provider: "cloudflare-gateway",
      resourceType: "PROVIDER",
      resourceId: input.operationId,
      details: {
        operationId: input.operationId,
        attemptCount: input.attemptCount,
        ...input.details,
      },
    });
  } catch (error) {
    // O journal continua sendo a fonte durável da operação.
    console.error("[SentinelNet] Operation audit failed:", error);
  }
}

async function getApprovedIndicators(): Promise<BlockingIndicator[]> {
  const rules = await BlockingRule.find({
    status: "APPROVED",
  })
    .select("assetType assetValue reason")
    .sort({
      assetType: 1,
      assetValue: 1,
      _id: 1,
    })
    .lean();

  const indicators = new Map<string, BlockingIndicator>();

  for (const rule of rules) {
    const key = `${rule.assetType}:${rule.assetValue.toLowerCase()}`;

    if (!indicators.has(key)) {
      indicators.set(key, {
        assetType: rule.assetType,
        assetValue: rule.assetValue,
        reason: rule.reason,
      });
    }
  }

  return [...indicators.values()];
}

export async function startCloudflareReconciliation(idempotencyKey: string) {
  const key = idempotencyKey.trim();

  if (key.length < 8 || key.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(key)) {
    throw new BlockingProviderOperationError(
      "Idempotency-Key must contain 8 to 128 valid characters.",
      400,
      "INVALID_IDEMPOTENCY_KEY",
    );
  }

  let operation = await BlockingProviderOperation.findOne({
    idempotencyKey: key,
  });

  if (!operation) {
    try {
      operation = await BlockingProviderOperation.create({
        idempotencyKey: key,
        provider: "cloudflare-gateway",
        operationType: "RECONCILIATION",
        status: "PENDING",
        requestedBy: getAuditContext()?.actor ?? "api-client",
        requestId: getAuditContext()?.requestId,
        indicators: [],
        attemptCount: 0,
        maxAttempts: MAX_ATTEMPTS,
      });
    } catch (error) {
      // Duas requisições simultâneas com a mesma chave.
      const duplicateKey =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000;

      if (!duplicateKey) {
        throw error;
      }

      operation = await BlockingProviderOperation.findOne({
        idempotencyKey: key,
      });
    }
  }

  if (!operation) {
    throw new BlockingProviderOperationError(
      "Could not create or retrieve provider operation.",
      500,
      "OPERATION_PERSISTENCE_FAILED",
    );
  }

  // Reutilização da operação concluída, sem executar novamente.
  if (operation.status === "COMPLETED") {
    return operation;
  }

  return executeCloudflareReconciliation(operation._id.toString(), false);
}

async function executeCloudflareReconciliation(
  operationId: string,
  forceRetry: boolean,
) {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new BlockingProviderOperationError(
      "Invalid operation ID.",
      400,
      "INVALID_OPERATION_ID",
    );
  }

  const now = new Date();
  const leaseToken = randomUUID();

  const retryCondition = forceRetry
    ? {
        status: "RETRYABLE",
        attemptCount: { $lt: MAX_ATTEMPTS },
      }
    : {
        status: "RETRYABLE",
        attemptCount: { $lt: MAX_ATTEMPTS },
        nextAttemptAt: { $lte: now },
      };

  const claimableConditions = [
    {
      status: "PENDING",
      attemptCount: { $lt: MAX_ATTEMPTS },
    },
    retryCondition,
    {
      status: "RUNNING",
      leaseExpiresAt: { $lte: now },
    },
  ];

  const claimed = await BlockingProviderOperation.findOneAndUpdate(
    {
      _id: operationId,
      attemptCount: { $lt: MAX_ATTEMPTS },
      $or: claimableConditions,
    },
    {
      $set: {
        status: "RUNNING",
        leaseToken,
        leaseExpiresAt: new Date(now.getTime() + LEASE_DURATION_MS),
        lastStartedAt: now,
      },
      $inc: {
        attemptCount: 1,
      },
      $unset: {
        nextAttemptAt: 1,
        lastError: 1,
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!claimed) {
    const current = await BlockingProviderOperation.findById(operationId);

    if (!current) {
      throw new BlockingProviderOperationError(
        "Provider operation not found.",
        404,
        "OPERATION_NOT_FOUND",
      );
    }

    return current;
  }

  await auditOperation({
    event: "PROVIDER_OPERATION_STARTED",
    result: "INFO",
    operationId,
    attemptCount: claimed.attemptCount,
    details: {
      recovery: claimed.attemptCount > 1,
    },
  });

  try {
    // O snapshot é atualizado em cada tentativa.
    // Evita reintroduzir indicadores que já foram retirados.
    const indicators = await getApprovedIndicators();

    const snapshotUpdated = await BlockingProviderOperation.findOneAndUpdate(
      {
        _id: operationId,
        status: "RUNNING",
        leaseToken,
      },
      {
        $set: { indicators },
      },
      {
        returnDocument: "after",
      },
    );

    if (!snapshotUpdated) {
      throw new BlockingProviderOperationError(
        "Operation lease was lost before provider execution.",
        409,
        "OPERATION_LEASE_LOST",
      );
    }

    const provider = CloudflareGatewayProvider.fromEnv();

    // Reconciliation é idempotente: consulta novamente o estado
    // real antes de decidir quais alterações ainda são necessárias.
    const result = await provider.reconcile(indicators);

    const completed = await BlockingProviderOperation.findOneAndUpdate(
      {
        _id: operationId,
        status: "RUNNING",
        leaseToken,
      },
      {
        $set: {
          status: "COMPLETED",
          completedAt: new Date(),
          result: result as unknown as Record<string, unknown>,
        },
        $unset: {
          leaseToken: 1,
          leaseExpiresAt: 1,
          nextAttemptAt: 1,
          lastError: 1,
        },
      },
      {
        returnDocument: "after",
      },
    );

    if (!completed) {
      // O provedor pode ter concluído.
      // A operação será retomada após o vencimento do lease.
      throw new BlockingProviderOperationError(
        "Provider completed but operation state was not committed.",
        409,
        "OPERATION_COMMIT_FAILED",
      );
    }

    await auditOperation({
      event:
        claimed.attemptCount > 1
          ? "PROVIDER_OPERATION_RECOVERED"
          : "PROVIDER_OPERATION_COMPLETED",
      result: "SUCCESS",
      operationId,
      attemptCount: claimed.attemptCount,
      details: {
        reconciliationStatus: result.status,
        applied: result.applied,
      },
    });

    return completed;
  } catch (error) {
    const message = getErrorMessage(error);
    const transient = isTransientError(error);

    const exhausted = claimed.attemptCount >= MAX_ATTEMPTS || !transient;

    const retryAfterMs =
      error instanceof CloudflareApiError ? error.retryAfterMs : 0;

    const nextAttemptAt = exhausted
      ? undefined
      : new Date(
          Date.now() +
            calculateOperationRetryDelayMs(claimed.attemptCount, retryAfterMs),
        );

    const updated = await BlockingProviderOperation.findOneAndUpdate(
      {
        _id: operationId,
        status: "RUNNING",
        leaseToken,
      },
      {
        $set: {
          status: exhausted ? "FAILED" : "RETRYABLE",
          lastError: message,
          ...(nextAttemptAt ? { nextAttemptAt } : {}),
        },
        $unset: {
          leaseToken: 1,
          leaseExpiresAt: 1,
        },
      },
      {
        returnDocument: "after",
      },
    );

    await auditOperation({
      event: exhausted
        ? "PROVIDER_OPERATION_EXHAUSTED"
        : "PROVIDER_OPERATION_RETRY_SCHEDULED",
      result: "FAILURE",
      operationId,
      attemptCount: claimed.attemptCount,
      details: {
        error: message,
        retryable: !exhausted,
        nextAttemptAt,
      },
    });

    /* return updated ?? (await BlockingProviderOperation.findById(operationId)); */

    const latest =
      updated ?? (await BlockingProviderOperation.findById(operationId));

    if (!latest) {
      throw new BlockingProviderOperationError(
        "Operation state could not be recovered.",
        500,
        "OPERATION_STATE_UNAVAILABLE",
      );
    }

    return latest;
  }
}

export async function retryCloudflareOperation(
  operationId: string,
  reason: string,
) {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new BlockingProviderOperationError(
      "Invalid operation ID.",
      400,
      "INVALID_OPERATION_ID",
    );
  }

  const recoveryReason = reason?.trim();

  if (
    !recoveryReason ||
    recoveryReason.length < 8 ||
    recoveryReason.length > 500
  ) {
    throw new BlockingProviderOperationError(
      "Recovery reason must contain between 8 and 500 characters.",
      400,
      "INVALID_RECOVERY_REASON",
    );
  }

  let operation = await BlockingProviderOperation.findById(operationId);

  if (!operation) {
    throw new BlockingProviderOperationError(
      "Provider operation not found.",
      404,
      "OPERATION_NOT_FOUND",
    );
  }

  if (operation.status === "COMPLETED") {
    return operation;
  }

  // Permite uma nova rodada manual após esgotar as tentativas.
  if (operation.status === "FAILED") {
    operation = await BlockingProviderOperation.findOneAndUpdate(
      {
        _id: operationId,
        status: "FAILED",
      },
      {
        $set: {
          status: "PENDING",
          attemptCount: 0,
        },
        $unset: {
          nextAttemptAt: 1,
          lastError: 1,
          leaseToken: 1,
          leaseExpiresAt: 1,
        },
      },
      {
        returnDocument: "after",
      },
    );

    if (!operation) {
      throw new BlockingProviderOperationError(
        "Operation could not be requeued.",
        409,
        "OPERATION_REQUEUE_CONFLICT",
      );
    }
  }

  await auditOperation({
    event: "PROVIDER_OPERATION_MANUAL_RETRY",
    result: "INFO",
    operationId,
    details: {
      reason: recoveryReason,
    },
  });

  return executeCloudflareReconciliation(operationId, false);
}

export async function listRecoverableCloudflareOperations() {
  const now = new Date();

  return BlockingProviderOperation.find({
    $or: [
      { status: "RETRYABLE" },
      { status: "FAILED" },
      {
        status: "RUNNING",
        leaseExpiresAt: { $lte: now },
      },
    ],
  })
    .select("-indicators -leaseToken")
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
}
