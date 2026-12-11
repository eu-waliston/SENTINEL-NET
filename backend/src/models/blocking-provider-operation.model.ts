import mongoose, {
  Schema,
  Document,
} from "mongoose";

import type {
  BlockingAssetType,
} from "../blocking/blocking.types.js";

export type BlockingProviderOperationStatus =
  | "PENDING"
  | "RUNNING"
  | "RETRYABLE"
  | "COMPLETED"
  | "FAILED";

export interface IProviderOperationIndicator {
  assetType: BlockingAssetType;
  assetValue: string;
  reason: string;
}

export interface IBlockingProviderOperation extends Document {
  idempotencyKey: string;

  provider: string;
  operationType: "RECONCILIATION";

  status: BlockingProviderOperationStatus;

  indicators: IProviderOperationIndicator[];

  attemptCount: number;
  maxAttempts: number;

  leaseToken?: string;
  leaseExpiresAt?: Date;
  nextAttemptAt?: Date;

  lastStartedAt?: Date;
  completedAt?: Date;

  lastError?: string;

  result?: Record<string, unknown>;

  requestedBy: string;
  requestId?: string;

  createdAt: Date;
  updatedAt: Date;
}

const indicatorSchema = new Schema<IProviderOperationIndicator>(
  {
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
    },
  },
  { _id: false },
);

const blockingProviderOperationSchema =
  new Schema<IBlockingProviderOperation>(
    {
      idempotencyKey: {
        type: String,
        required: true,
        maxlength: 128,
      },

      provider: {
        type: String,
        required: true,
        default: "cloudflare-gateway",
      },

      operationType: {
        type: String,
        enum: ["RECONCILIATION"],
        required: true,
      },

      status: {
        type: String,
        enum: [
          "PENDING",
          "RUNNING",
          "RETRYABLE",
          "COMPLETED",
          "FAILED",
        ],
        default: "PENDING",
        required: true,
        index: true,
      },

      indicators: {
        type: [indicatorSchema],
        default: [],
      },

      attemptCount: {
        type: Number,
        default: 0,
        min: 0,
      },

      maxAttempts: {
        type: Number,
        default: 5,
        min: 1,
      },

      leaseToken: String,
      leaseExpiresAt: Date,
      nextAttemptAt: Date,

      lastStartedAt: Date,
      completedAt: Date,

      lastError: {
        type: String,
        maxlength: 2000,
      },

      result: {
        type: Schema.Types.Mixed,
        default: null,
      },

      requestedBy: {
        type: String,
        default: "api-client",
      },

      requestId: String,
    },
    {
      timestamps: true,
    },
  );

blockingProviderOperationSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

blockingProviderOperationSchema.index({
  status: 1,
  nextAttemptAt: 1,
});

blockingProviderOperationSchema.index({
  status: 1,
  leaseExpiresAt: 1,
});

export const BlockingProviderOperation =
  mongoose.models.BlockingProviderOperation ||
  mongoose.model<IBlockingProviderOperation>(
    "BlockingProviderOperation",
    blockingProviderOperationSchema,
  );