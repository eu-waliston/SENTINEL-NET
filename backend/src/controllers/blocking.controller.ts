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
} from "../services/blocking.service.js";

import { unblockBlockingRule } from "../services/blocking.service.js";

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
    const ruleId =
      typeof req.query.ruleId === "string" ? req.query.ruleId : undefined;

    const events = await listBlockingAudit(ruleId);

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
    });
  } catch (error) {
    handleError(error, res, next);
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
