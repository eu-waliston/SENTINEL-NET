import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { timingSafeEqual } from "node:crypto";

import { setAuditActor } from "../utils/audit-context.js";
import { recordBlockingAudit } from "../services/blocking-audit.service.js";

async function auditAuthenticationFailure(
  reason: string,
): Promise<void> {
  try {
    await recordBlockingAudit({
      event: "AUTH_REJECTED",
      result: "FAILURE",
      actor: "unauthenticated",
      resourceType: "PROVIDER",
      details: { reason },
    });
  } catch (error) {
    console.error(
      "[SentinelNet] Failed to audit authentication rejection:",
      error,
    );
  }
}

export async function blockingAdminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const expected = process.env.BLOCKING_ADMIN_KEY;
  const provided = req.header("X-Blocking-Admin-Key");

  if (!expected) {
    await auditAuthenticationFailure("ADMIN_KEY_NOT_CONFIGURED");

    res.status(503).json({
      success: false,
      message: "Blocking administration is not configured.",
    });
    return;
  }

  if (!provided) {
    await auditAuthenticationFailure("MISSING_ADMIN_KEY");

    res.status(401).json({
      success: false,
      message: "Administrative key is required.",
    });
    return;
  }

  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);

  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    await auditAuthenticationFailure("INVALID_ADMIN_KEY");

    res.status(403).json({
      success: false,
      message: "Invalid administrative key.",
    });
    return;
  }

  setAuditActor(
    process.env.BLOCKING_ADMIN_ACTOR?.trim() || "blocking-admin",
  );

  next();
}