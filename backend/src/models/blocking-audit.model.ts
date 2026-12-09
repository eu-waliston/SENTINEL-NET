import mongoose, { Schema, Document, Types } from "mongoose";

import type {
  BlockingAuditEvent,
  BlockingAuditResult,
  BlockingAuditResource,
} from "../blocking/blocking.types.js";

import { BLOCKING_AUDIT_EVENTS } from "../blocking/blocking.types.js";

export interface IBlockingAudit extends Document {
  ruleId?: Types.ObjectId;
  infrastructureId?: Types.ObjectId;

  requestId?: string;

  event: BlockingAuditEvent;
  actor: string;
  result: BlockingAuditResult;

  resourceType?: BlockingAuditResource;
  resourceId?: string;

  provider?: string;

  details: Record<string, unknown>;

  createdAt: Date;
}

const blockingAuditSchema = new Schema<IBlockingAudit>(
  {
    ruleId: {
      type: Schema.Types.ObjectId,
      ref: "BlockingRule",
      index: true,
    },

    infrastructureId: {
      type: Schema.Types.ObjectId,
      ref: "Infrastructure",
      index: true,
    },

    requestId: {
      type: String,
      index: true,
    },

    event: {
      type: String,
      enum: BLOCKING_AUDIT_EVENTS,
      required: true,
      index: true,
    },

    actor: {
      type: String,
      required: true,
      default: "api-client",
      maxlength: 128,
      index: true,
    },

    result: {
      type: String,
      enum: ["INFO", "SUCCESS", "FAILURE"],
      default: "SUCCESS",
      required: true,
      index: true,
    },

    resourceType: {
      type: String,
      enum: [
        "BLOCKING_RULE",
        "INFRASTRUCTURE",
        "ALLOWLIST",
        "PROVIDER",
      ],
    },

    resourceId: {
      type: String,
      index: true,
    },

    provider: {
      type: String,
      index: true,
    },

    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
  },
);

// Auditoria somente append-only.
blockingAuditSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("Blocking audit records are immutable.");
  }
});

const forbiddenQueryOperations = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;

for (const operation of forbiddenQueryOperations) {
  blockingAuditSchema.pre(operation, function () {
    throw new Error("Blocking audit records are immutable.");
  });
}

blockingAuditSchema.pre(
  "deleteOne",
  { document: true, query: false },
  function () {
    throw new Error("Blocking audit records are immutable.");
  },
);

blockingAuditSchema.index({
  createdAt: -1,
  _id: -1,
});

blockingAuditSchema.index({
  ruleId: 1,
  createdAt: -1,
});

blockingAuditSchema.index({
  infrastructureId: 1,
  createdAt: -1,
});

export const BlockingAudit =
  mongoose.models.BlockingAudit ||
  mongoose.model<IBlockingAudit>(
    "BlockingAudit",
    blockingAuditSchema,
  );