import { Types } from "mongoose";

import { BlockingAudit } from "../models/blocking-audit.model.js";

import { BLOCKING_AUDIT_EVENTS } from "../blocking/blocking.types.js";

import type {
  BlockingAuditEvent,
  BlockingAuditResult,
  BlockingAuditResource,
} from "../blocking/blocking.types.js";

import { getAuditContext } from "../utils/audit-context.js";

const sensitiveKeyPattern =
  /authorization|token|secret|password|api.?key|admin.?key/i;

export class BlockingAuditQueryError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "BlockingAuditQueryError";
  }
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 5) {
    return "[MAX_DEPTH]";
  }

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }

  if (typeof value === "string") {
    return value.slice(0, 2000);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === "object") {
    const objectValue = value as Record<string, unknown>;

    if (typeof objectValue.toHexString === "function") {
      return String(objectValue.toHexString());
    }

    return Object.fromEntries(
      Object.entries(objectValue)
        .slice(0, 50)
        .map(([key, item]) => [
          key,
          sensitiveKeyPattern.test(key)
            ? "[REDACTED]"
            : sanitizeValue(item, depth + 1),
        ]),
    );
  }

  return String(value);
}

export interface RecordBlockingAuditInput {
  event: BlockingAuditEvent;
  ruleId?: Types.ObjectId;
  infrastructureId?: Types.ObjectId;

  actor?: string;
  result?: BlockingAuditResult;

  resourceType?: BlockingAuditResource;
  resourceId?: string;

  provider?: string;

  details?: Record<string, unknown>;
}

export async function recordBlockingAudit(input: RecordBlockingAuditInput) {
  const context = getAuditContext();

  const defaultResult: BlockingAuditResult =
    input.event.endsWith("_FAILED") || input.event === "AUTH_REJECTED"
      ? "FAILURE"
      : ["REQUESTED", "UNBLOCK_REQUESTED", "PROVIDER_SYNC_STARTED"].includes(
            input.event,
          )
        ? "INFO"
        : "SUCCESS";

  const resourceType =
    input.resourceType ??
    (input.ruleId
      ? "BLOCKING_RULE"
      : input.infrastructureId
        ? "INFRASTRUCTURE"
        : input.provider
          ? "PROVIDER"
          : "ALLOWLIST");

  const resourceId =
    input.resourceId ??
    (input.ruleId
      ? input.ruleId.toString()
      : input.infrastructureId
        ? input.infrastructureId.toString()
        : undefined);

  const details = sanitizeValue(input.details ?? {}) as Record<string, unknown>;

  return BlockingAudit.create({
    ruleId: input.ruleId,
    infrastructureId: input.infrastructureId,

    requestId: context?.requestId,

    event: input.event,
    actor: input.actor ?? context?.actor ?? "api-client",
    result: input.result ?? defaultResult,

    resourceType,
    resourceId,

    provider: input.provider,

    details,
  });
}

export interface BlockingAuditFilters {
  ruleId?: string;
  infrastructureId?: string;
  event?: string;
  actor?: string;
  provider?: string;
  result?: string;
  from?: string;
  to?: string;
  limit?: string;
}

function buildAuditFilter(
  filters: BlockingAuditFilters,
): Record<string, unknown> {
  const query: Record<string, unknown> = {};

  if (filters.ruleId) {
    if (!Types.ObjectId.isValid(filters.ruleId)) {
      throw new BlockingAuditQueryError("Invalid rule ID.", "INVALID_RULE_ID");
    }

    query.ruleId = new Types.ObjectId(filters.ruleId);
  }

  if (filters.infrastructureId) {
    if (!Types.ObjectId.isValid(filters.infrastructureId)) {
      throw new BlockingAuditQueryError(
        "Invalid infrastructure ID.",
        "INVALID_INFRASTRUCTURE_ID",
      );
    }

    query.infrastructureId = new Types.ObjectId(filters.infrastructureId);
  }

  if (filters.event) {
    if (!BLOCKING_AUDIT_EVENTS.includes(filters.event as BlockingAuditEvent)) {
      throw new BlockingAuditQueryError(
        "Invalid audit event.",
        "INVALID_AUDIT_EVENT",
      );
    }

    query.event = filters.event;
  }

  if (filters.result) {
    if (!["INFO", "SUCCESS", "FAILURE"].includes(filters.result)) {
      throw new BlockingAuditQueryError(
        "Invalid audit result.",
        "INVALID_AUDIT_RESULT",
      );
    }

    query.result = filters.result;
  }

  if (filters.actor) {
    if (filters.actor.length > 128) {
      throw new BlockingAuditQueryError(
        "Actor filter is too long.",
        "INVALID_ACTOR",
      );
    }

    query.actor = filters.actor;
  }

  if (filters.provider) {
    if (filters.provider.length > 128) {
      throw new BlockingAuditQueryError(
        "Provider filter is too long.",
        "INVALID_PROVIDER",
      );
    }

    query.provider = filters.provider;
  }

  if (filters.from || filters.to) {
    const createdAt: Record<string, Date> = {};

    if (filters.from) {
      const from = new Date(filters.from);

      if (Number.isNaN(from.getTime())) {
        throw new BlockingAuditQueryError(
          "Invalid start date.",
          "INVALID_FROM_DATE",
        );
      }

      createdAt.$gte = from;
    }

    if (filters.to) {
      const to = new Date(filters.to);

      if (Number.isNaN(to.getTime())) {
        throw new BlockingAuditQueryError(
          "Invalid end date.",
          "INVALID_TO_DATE",
        );
      }

      createdAt.$lte = to;
    }

    if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
      throw new BlockingAuditQueryError(
        "Start date must be before end date.",
        "INVALID_DATE_RANGE",
      );
    }

    query.createdAt = createdAt;
  }

  return query;
}

function getLimit(value?: string): number {
  const limit = value === undefined ? 100 : Number(value);

  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new BlockingAuditQueryError(
      "Limit must be between 1 and 200.",
      "INVALID_LIMIT",
    );
  }

  return limit;
}

export async function queryBlockingAudit(filters: BlockingAuditFilters = {}) {
  const query = buildAuditFilter(filters);
  const limit = getLimit(filters.limit);

  return BlockingAudit.find(query)
    .populate("ruleId", "assetType assetValue status")
    .populate("infrastructureId", "type value")
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .lean();
}

export async function summarizeBlockingAudit(
  filters: BlockingAuditFilters = {},
) {
  const query = buildAuditFilter(filters);

  const [summary] = await BlockingAudit.aggregate([
    { $match: query },
    {
      $facet: {
        totals: [{ $count: "total" }],
        byEvent: [
          {
            $group: {
              _id: "$event",
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1 } },
        ],
        byResult: [
          {
            $group: {
              _id: "$result",
              count: { $sum: 1 },
            },
          },
        ],
        byProvider: [
          {
            $match: { provider: { $exists: true } },
          },
          {
            $group: {
              _id: "$provider",
              count: { $sum: 1 },
            },
          },
        ],
        latest: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 1 },
          {
            $project: {
              event: 1,
              actor: 1,
              result: 1,
              provider: 1,
              requestId: 1,
              createdAt: 1,
            },
          },
        ],
      },
    },
  ]);

  return {
    total: summary?.totals?.[0]?.total ?? 0,
    byEvent: summary?.byEvent ?? [],
    byResult: summary?.byResult ?? [],
    byProvider: summary?.byProvider ?? [],
    latest: summary?.latest?.[0] ?? null,
  };
}
