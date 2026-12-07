import mongoose, { Schema, Document } from "mongoose";
import type { BlockingAssetType } from "../blocking/blocking.types.js";

export interface IBlockingAllowlist extends Document {
  assetType: BlockingAssetType;
  assetValue: string;
  reason: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const blockingAllowlistSchema = new Schema<IBlockingAllowlist>(
  {
    assetType: {
      type: String,
      enum: ["DOMAIN", "IP"],
      required: true,
    },
    assetValue: {
      type: String,
      required: true,
      trim: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
    },
    createdBy: {
      type: String,
      default: "api-client",
    },
  },
  {
    timestamps: true,
  },
);

blockingAllowlistSchema.index(
  { assetType: 1, assetValue: 1 },
  { unique: true },
);

export const BlockingAllowlist =
  mongoose.models.BlockingAllowlist ||
  mongoose.model<IBlockingAllowlist>(
    "BlockingAllowlist",
    blockingAllowlistSchema,
  );
