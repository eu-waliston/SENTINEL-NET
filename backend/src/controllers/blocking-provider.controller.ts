import type { Request, Response, NextFunction } from "express";

import { BlockingRule } from "../models/blocking-rule.model.js";

import { CloudflareGatewayProvider } from "../blocking/providers/cloudflare-gateway.provider.js";

import { recordBlockingAudit } from "../services/blocking-audit.service.js";

import type {
  BlockingAuditEvent,
  BlockingAuditResult,
} from "../blocking/blocking.types.js";

import type { BlockingIndicator } from "../blocking/providers/blocking-provider.types.js";

import { randomUUID } from "node:crypto";

import { BlockingProviderOperation } from "../models/blocking-provider-operation.model.js";

import {
  BlockingProviderOperationError,
  startCloudflareReconciliation,
  retryCloudflareOperation,
  listRecoverableCloudflareOperations,
} from "../services/blocking-provider-operation.service.js";

async function auditProviderEvent(
  event: BlockingAuditEvent,
  result: BlockingAuditResult,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await recordBlockingAudit({
      event,
      result,
      provider: "cloudflare-gateway",
      resourceType: "PROVIDER",
      resourceId: "cloudflare-gateway",
      details,
    });
  } catch (error) {
    console.error("[SentinelNet] Provider audit recording failed:", error);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown provider error";
}

export async function cloudflareStatus(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const provider = CloudflareGatewayProvider.fromEnv();
    const status = await provider.healthCheck();

    await auditProviderEvent("PROVIDER_HEALTH_CHECKED", "SUCCESS", status);

    res.status(200).json({
      success: true,
      provider: "cloudflare-gateway",
      ...status,
    });
  } catch (error) {
    await auditProviderEvent("PROVIDER_HEALTH_CHECKED", "FAILURE", {
      error: errorMessage(error),
    });

    next(error);
  }
}

export async function setupCloudflare(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const provider = CloudflareGatewayProvider.fromEnv();
    const result = await provider.provision();

    await auditProviderEvent(
      "PROVIDER_SETUP_COMPLETED",
      "SUCCESS",
      result as unknown as Record<string, unknown>,
    );

    res.status(200).json({
      success: true,
      message: "Cloudflare resources provisioned.",
      result,
    });
  } catch (error) {
    await auditProviderEvent("PROVIDER_SETUP_FAILED", "FAILURE", {
      error: errorMessage(error),
    });

    next(error);
  }
}

async function getApprovedIndicators(): Promise<BlockingIndicator[]> {
  const rules = await BlockingRule.find({
    status: "APPROVED",
  })
    .select("assetType assetValue reason")
    .lean();

  return rules.map((rule) => ({
    assetType: rule.assetType,
    assetValue: rule.assetValue,
    reason: rule.reason,
  }));
}

export async function inspectCloudflareDrift(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const provider = CloudflareGatewayProvider.fromEnv();
    const indicators = await getApprovedIndicators();

    const result = await provider.inspectState(indicators);

    await auditProviderEvent(
      "PROVIDER_DRIFT_CHECKED",
      result.status === "IN_SYNC" ? "SUCCESS" : "INFO",
      {
        status: result.status,
        domains: result.domains,
        ips: result.ips,
      },
    );

    res.status(200).json({
      success: true,
      message: "Cloudflare state inspected.",
      result,
    });
  } catch (error) {
    await auditProviderEvent("PROVIDER_DRIFT_CHECKED", "FAILURE", {
      error: errorMessage(error),
    });

    next(error);
  }
}

interface ProviderOperationView {
  _id: {
    toString(): string;
  };

  status: string;
  attemptCount: number;
  maxAttempts: number;

  nextAttemptAt?: Date;
  lastStartedAt?: Date;
  completedAt?: Date;

  lastError?: string;
  result?: unknown;

  createdAt?: Date;
  updatedAt?: Date;
}

function publicOperation(operation: ProviderOperationView) {
  return {
    id: operation._id.toString(),
    status: operation.status,
    attemptCount: operation.attemptCount,
    maxAttempts: operation.maxAttempts,
    nextAttemptAt: operation.nextAttemptAt,
    lastStartedAt: operation.lastStartedAt,
    completedAt: operation.completedAt,
    lastError: operation.lastError,
    result: operation.result,
    createdAt: operation.createdAt,
    updatedAt: operation.updatedAt,
  };
}

function handleOperationError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof BlockingProviderOperationError) {
    res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
    return;
  }

  next(error);
}

export async function reconcileCloudflare(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const idempotencyKey =
      req.header("Idempotency-Key") ||
      req.header("X-Request-ID") ||
      randomUUID();

    const operation = await startCloudflareReconciliation(idempotencyKey);

    const completed = operation.status === "COMPLETED";
    const running = operation.status === "RUNNING";

    res.status(completed ? 200 : running ? 202 : 502).json({
      success: completed,
      message: completed
        ? "Cloudflare reconciliation completed."
        : "Cloudflare reconciliation requires recovery.",
      operation: publicOperation(operation),
    });
  } catch (error) {
    handleOperationError(error, res, next);
  }
}

export async function retryCloudflareProviderOperation(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { reason } = req.body ?? {};

    const operation = await retryCloudflareOperation(
      req.params.id as string,
      reason,
    );

    res
      .status(
        operation.status === "COMPLETED"
          ? 200
          : operation.status === "RUNNING"
            ? 202
            : 502,
      )
      .json({
        success: operation.status === "COMPLETED",
        message: "Provider operation recovery processed.",
        operation: publicOperation(operation),
      });
  } catch (error) {
    handleOperationError(error, res, next);
  }
}

export async function getRecoverableProviderOperations(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const operations = await listRecoverableCloudflareOperations();

    res.status(200).json({
      success: true,
      count: operations.length,
      data: operations,
    });
  } catch (error) {
    next(error);
  }
}

// Compatibilidade com os clientes que ainda usam /sync.
export async function syncCloudflare(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return reconcileCloudflare(req, res, next);
}
