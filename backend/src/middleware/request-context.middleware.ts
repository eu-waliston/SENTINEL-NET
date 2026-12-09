import { randomUUID } from "node:crypto";
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { runWithAuditContext } from "../utils/audit-context.js";

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const suppliedId = req.header("X-Request-ID");

  const validId =
    typeof suppliedId === "string" &&
    /^[a-zA-Z0-9._:-]{8,128}$/.test(suppliedId);

  const requestId = validId ? suppliedId : randomUUID();

  res.setHeader("X-Request-ID", requestId);

  runWithAuditContext(
    {
      requestId,
      actor: "api-client",
    },
    () => next(),
  );
}