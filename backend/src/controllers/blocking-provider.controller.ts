import type { Request, Response, NextFunction } from "express";

import { BlockingRule } from "../models/blocking-rule.model";
import { CloudflareGatewayProvider } from "../blocking/providers/cloudflare-gateway.provider";

export async function cloudflareStatus(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const provider = CloudflareGatewayProvider.fromEnv();
    const status = await provider.healthCheck();

    res.status(200).json({
      success: true,
      provider: "cloudflare-gateway",
      ...status,
    });
  } catch (error) {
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

    res.status(200).json({
      success: true,
      message: "Cloudflare resources provisioned.",
      result,
    });
  } catch (error) {
    next(error);
  }
}

export async function syncCloudflare(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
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

    res.status(200).json({
      success: true,
      message: "Approved indicators synchronized.",
      result,
    });
  } catch (error) {
    next(error);
  }
}
