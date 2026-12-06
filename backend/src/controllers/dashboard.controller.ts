import type { Request, Response, NextFunction } from "express";

import mongoose from "mongoose";

import { getDashboardOverview } from "../services/dashboard.service.js";

import {
  listAlerts,
  markAlertAsRead,
  resolveAlert,
} from "../services/alert.service.js";

const SEVERITIES = ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

const STATUSES = ["UNREAD", "READ", "RESOLVED"] as const;

export async function dashboardOverview(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const days = Number(req.query.days ?? 7);

    if (!Number.isInteger(days) || days < 1 || days > 90) {
      res.status(400).json({
        success: false,
        message: "Days must be an integer between 1 and 90",
      });
      return;
    }

    const data = await getDashboardOverview(days);

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function dashboardAlerts(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { status, severity } = req.query;
    const limit = Number(req.query.limit ?? 50);

    if (
      status !== undefined &&
      (typeof status !== "string" ||
        !STATUSES.includes(status as (typeof STATUSES)[number]))
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid alert status",
      });
      return;
    }

    if (
      severity !== undefined &&
      (typeof severity !== "string" ||
        !SEVERITIES.includes(severity as (typeof SEVERITIES)[number]))
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid alert severity",
      });
      return;
    }

    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      res.status(400).json({
        success: false,
        message: "Limit must be between 1 and 100",
      });
      return;
    }

    const data = await listAlerts({
      status: status as (typeof STATUSES)[number] | undefined,
      severity: severity as (typeof SEVERITIES)[number] | undefined,
      limit,
    });

    res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function readDashboardAlert(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const  id  = req.params.id;

    if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid alert ID",
      });
      return;
    }

    const alert = await markAlertAsRead(id);

    if (!alert) {
      res.status(404).json({
        success: false,
        message: "Unread alert not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: alert,
    });
  } catch (error) {
    next(error);
  }
}

export async function resolveDashboardAlert(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = req.params.id;

    if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid alert ID",
      });
      return;
    }

    const alert = await resolveAlert(id);

    if (!alert) {
      res.status(404).json({
        success: false,
        message: "Alert not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: alert,
    });
  } catch (error) {
    next(error);
  }
}
