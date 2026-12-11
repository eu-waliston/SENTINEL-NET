import type { Request, Response, NextFunction } from "express";

import {
  BlockingServiceError,
  requestBlockingRule,
  approveBlockingRule,
  rejectBlockingRule,
  simulateBlockingRule,
  listBlockingRules,
  listAllowlistEntries,
  addAllowlistEntry,
  removeAllowlistEntry,
  listBlockingAudit,
  recoverUnblockingRule,
} from "../services/blocking.service.js";

import { unblockBlockingRule } from "../services/blocking.service.js";

import {
  queryBlockingAudit,
  summarizeBlockingAudit,
  BlockingAuditQueryError,
} from "../services/blocking-audit.service.js";

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof BlockingServiceError) {
    res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
    return;
  }

  next(error);
}

export async function createBlockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { infrastructureId, reason } = req.body;

    const rule = await requestBlockingRule({
      infrastructureId,
      reason,
    });

    res.status(201).json({
      success: true,
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function approveBlockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rule = await approveBlockingRule(req.params.id as string);

    res.status(200).json({
      success: true,
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function rejectBlockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { reason } = req.body;

    const rule = await rejectBlockingRule(req.params.id as string, reason);

    res.status(200).json({
      success: true,
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function simulateBlockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rule = await simulateBlockingRule(req.params.id as string);

    res.status(200).json({
      success: true,
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function getBlockingRules(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;

    const rules = await listBlockingRules(status);

    res.status(200).json({
      success: true,
      count: rules.length,
      data: rules,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function getBlockingAllowlist(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const entries = await listAllowlistEntries();

    res.status(200).json({
      success: true,
      count: entries.length,
      data: entries,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function createBlockingAllowlistEntry(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { assetType, assetValue, reason } = req.body;

    const entry = await addAllowlistEntry({
      assetType,
      assetValue,
      reason,
    });

    res.status(201).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function deleteBlockingAllowlistEntry(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const entry = await removeAllowlistEntry(req.params.id as string);

    res.status(200).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function getBlockingAudit(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const queryValue = (value: unknown): string | undefined =>
      typeof value === "string" ? value : undefined;

    const events = await queryBlockingAudit({
      ruleId: queryValue(req.query.ruleId),
      infrastructureId: queryValue(req.query.infrastructureId),
      event: queryValue(req.query.event),
      actor: queryValue(req.query.actor),
      provider: queryValue(req.query.provider),
      result: queryValue(req.query.result),
      from: queryValue(req.query.from),
      to: queryValue(req.query.to),
      limit: queryValue(req.query.limit),
    });

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
    });
  } catch (error) {
    if (error instanceof BlockingAuditQueryError) {
      res.status(400).json({
        success: false,
        code: error.code,
        message: error.message,
      });
      return;
    }

    next(error);
  }
}

export async function getBlockingAuditSummary(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const queryValue = (value: unknown): string | undefined =>
      typeof value === "string" ? value : undefined;

    const summary = await summarizeBlockingAudit({
      ruleId: queryValue(req.query.ruleId),
      infrastructureId: queryValue(req.query.infrastructureId),
      event: queryValue(req.query.event),
      actor: queryValue(req.query.actor),
      provider: queryValue(req.query.provider),
      result: queryValue(req.query.result),
      from: queryValue(req.query.from),
      to: queryValue(req.query.to),
    });

    res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (error) {
    if (error instanceof BlockingAuditQueryError) {
      res.status(400).json({
        success: false,
        code: error.code,
        message: error.message,
      });
      return;
    }

    next(error);
  }
}

export async function unblockBlockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { reason } = req.body ?? {};

    const rule = await unblockBlockingRule(req.params.id as string, reason);

    res.status(200).json({
      success: true,
      message: "Blocking rule withdrawn.",
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function recoverUnblockingRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rule = await recoverUnblockingRule(req.params.id as string);

    res.status(200).json({
      success: true,
      message: "Interrupted unblocking operation recovered.",
      data: rule,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}
