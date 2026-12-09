import mongoose, { Schema, Document, Types } from "mongoose";
import type { BlockingAuditEvent } from "../blocking/blocking.types.js";

export interface IBlockingAudit extends Document {
  ruleId?: Types.ObjectId;
  infrastructureId?: Types.ObjectId;

  event: BlockingAuditEvent;
  actor: string;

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

    event: {
      type: String,
      enum: [
        "REQUESTED",
        "APPROVED",
        "REJECTED",
        "SIMULATED",
        "ALLOWLIST_ADDED",
        "ALLOWLIST_REMOVED",
        "UNBLOCK_REQUESTED",
        "UNBLOCKED",
        "UNBLOCK_FAILED",
      ],
      required: true,
    },

    actor: {
      type: String,
      required: true,
      default: "api-client",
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

blockingAuditSchema.index({
  createdAt: -1,
});

export const BlockingAudit =
  mongoose.models.BlockingAudit ||
  mongoose.model<IBlockingAudit>("BlockingAudit", blockingAuditSchema);
