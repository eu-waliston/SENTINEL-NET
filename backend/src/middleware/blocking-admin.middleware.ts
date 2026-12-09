import type { Request, Response, NextFunction } from "express";

import { timingSafeEqual } from "node:crypto";

export function blockingAdminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const expected = process.env.BLOCKING_ADMIN_KEY;
  const provided = req.header("X-Blocking-Admin-Key");

  if (!expected) {
    res.status(503).json({
      success: false,
      message: "Blocking administration is not configured.",
    });
    return;
  }

  if (!provided) {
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
    res.status(403).json({
      success: false,
      message: "Invalid administrative key.",
    });
    return;
  }

  next();
}
