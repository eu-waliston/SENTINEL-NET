import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { BlockingRule } from "../models/blocking-rule.model.js";

import {
  CloudflareGatewayProvider,
} from "../blocking/providers/cloudflare-gateway.provider.js";

import {
  recordBlockingAudit,
} from "../services/blocking-audit.service.js";

import type {
  BlockingAuditEvent,
  BlockingAuditResult,
} from "../blocking/blocking.types.js";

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
    console.error(
      "[SentinelNet] Provider audit recording failed:",
      error,
    );
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unknown provider error";
}

export async function cloudflareStatus(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const provider = CloudflareGatewayProvider.fromEnv();
    const status = await provider.healthCheck();

    await auditProviderEvent(
      "PROVIDER_HEALTH_CHECKED",
      "SUCCESS",
      status,
    );

    res.status(200).json({
      success: true,
      provider: "cloudflare-gateway",
      ...status,
    });
  } catch (error) {
    await auditProviderEvent(
      "PROVIDER_HEALTH_CHECKED",
      "FAILURE",
      { error: errorMessage(error) },
    );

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
    await auditProviderEvent(
      "PROVIDER_SETUP_FAILED",
      "FAILURE",
      { error: errorMessage(error) },
    );

    next(error);
  }
}

export async function syncCloudflare(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await auditProviderEvent(
    "PROVIDER_SYNC_STARTED",
    "INFO",
  );

  try {
    const provider = CloudflareGatewayProvider.fromEnv();

    const approvedRules = await BlockingRule.find({
      status: "APPROVED",
    })
      .select("assetType assetValue reason")
      .lean();

    const result = await provider.synchronize(
      approvedRules.map((rule) => ({
        assetType: rule.assetType,
        assetValue: rule.assetValue,
        reason: rule.reason,
      })),
    );

    await auditProviderEvent(
      "PROVIDER_SYNC_COMPLETED",
      "SUCCESS",
      {
        ...result,
        approvedRuleCount: approvedRules.length,
      },
    );

    res.status(200).json({
      success: true,
      message: "Approved indicators synchronized.",
      result,
    });
  } catch (error) {
    await auditProviderEvent(
      "PROVIDER_SYNC_FAILED",
      "FAILURE",
      { error: errorMessage(error) },
    );

    next(error);
  }
}