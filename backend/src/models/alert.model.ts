import { Schema, model, models, Types } from "mongoose";

export type AlertSeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type AlertStatus = "UNREAD" | "READ" | "RESOLVED";

export interface IAlert {
  anomalyId: Types.ObjectId;
  infrastructureId: Types.ObjectId;
  category: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  status: AlertStatus;
  firstDetectedAt: Date;
  lastDetectedAt: Date;
  occurrences: number;
  readAt?: Date;
  resolvedAt?: Date;
}

const alertSchema = new Schema<IAlert>(
  {
    anomalyId: {
      type: Schema.Types.ObjectId,
      ref: "Anomaly",
      required: true,
      unique: true,
    },
    infrastructureId: {
      type: Schema.Types.ObjectId,
      ref: "Infrastructure",
      required: true,
    },
    category: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    severity: {
      type: String,
      enum: ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
      default: "MEDIUM",
    },
    status: {
      type: String,
      enum: ["UNREAD", "READ", "RESOLVED"],
      default: "UNREAD",
    },
    firstDetectedAt: {
      type: Date,
      required: true,
    },
    lastDetectedAt: {
      type: Date,
      required: true,
    },
    occurrences: {
      type: Number,
      default: 1,
      min: 1,
    },
    readAt: Date,
    resolvedAt: Date,
  },
  {
    timestamps: true,
  },
);

alertSchema.index({ status: 1, severity: 1, lastDetectedAt: -1 });
alertSchema.index({ infrastructureId: 1, lastDetectedAt: -1 });

export const Alert = models.Alert || model<IAlert>("Alert", alertSchema);
