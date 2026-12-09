import mongoose, { Schema, Document, Types } from "mongoose";
import type {
  BlockingAssetType,
  BlockingRuleStatus,
  BlockingSimulationResult,
} from "../blocking/blocking.types.js";

export interface IBlockingRule extends Document {
  infrastructureId: Types.ObjectId;
  riskAssessmentId: Types.ObjectId;

  assetType: BlockingAssetType;
  assetValue: string;

  reason: string;

  riskScore: number;
  confidence: number;
  riskLevel: string;

  status: BlockingRuleStatus;
  mode: "DRY_RUN";

  requestedAt: Date;
  reviewedAt?: Date;
  simulatedAt?: Date;

  approvedBy?: string;
  rejectionReason?: string;

  providerResult?: BlockingSimulationResult;

  // Unblocking
  unblockedAt?: Date;
  unblockedBy?: string;
  unblockingReason?: string;
  providerRemovalResult?: Record<string, unknown> | null;
}

const blockingRuleSchema = new Schema<IBlockingRule>(
  {
    unblockedAt: Date,
    unblockedBy: String,

    unblockingReason: {
      type: String,
      maxlength: 500,
    },

    providerRemovalResult: {
      type: Schema.Types.Mixed,
      default: null,
    },
    infrastructureId: {
      type: Schema.Types.ObjectId,
      ref: "Infrastructure",
      required: true,
      index: true,
    },

    riskAssessmentId: {
      type: Schema.Types.ObjectId,
      ref: "RiskAssessment",
      required: true,
    },

    assetType: {
      type: String,
      enum: ["DOMAIN", "IP"],
      required: true,
    },

    assetValue: {
      type: String,
      required: true,
    },

    reason: {
      type: String,
      required: true,
      maxlength: 500,
    },

    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },

    confidence: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },

    riskLevel: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: [
        "PENDING_APPROVAL",
        "APPROVED",
        "REJECTED",
        "SIMULATED",
        "UNBLOCKING",
        "UNBLOCKED",
      ],
      default: "PENDING_APPROVAL",
      index: true,
    },

    mode: {
      type: String,
      enum: ["DRY_RUN"],
      default: "DRY_RUN",
      required: true,
    },

    requestedAt: {
      type: Date,
      default: Date.now,
    },

    reviewedAt: Date,
    simulatedAt: Date,

    approvedBy: String,
    rejectionReason: String,

    providerResult: {
      type: Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

blockingRuleSchema.index({
  infrastructureId: 1,
  requestedAt: -1,
});

blockingRuleSchema.index({ riskAssessmentId: 1 }, { unique: true });

export const BlockingRule =
  mongoose.models.BlockingRule ||
  mongoose.model<IBlockingRule>("BlockingRule", blockingRuleSchema);
