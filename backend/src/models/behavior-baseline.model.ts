import mongoose, { Schema, Document } from "mongoose";

export interface IBehaviorBaseline extends Document {
  infrastructureId: mongoose.Types.ObjectId;
  recordFingerprint: string;
  records: {
    type: string;
    value: string;
  }[];
  observationCount: number;
  firstObservedAt: Date;
  lastObservedAt: Date;
  updatedAt: Date;
}

const behaviorBaselineSchema =
  new Schema<IBehaviorBaseline>(
    {
      infrastructureId: {
        type: Schema.Types.ObjectId,
        ref: "Infrastructure",
        required: true,
        unique: true
      },

      recordFingerprint: {
        type: String,
        required: true
      },

      records: {
        type: [
          {
            type: {
              type: String,
              required: true
            },
            value: {
              type: String,
              required: true
            }
          }
        ],
        default: []
      },

      observationCount: {
        type: Number,
        default: 1,
        min: 1
      },

      firstObservedAt: {
        type: Date,
        required: true
      },

      lastObservedAt: {
        type: Date,
        required: true
      }
    },
    {
      timestamps: true
    }
  );

export const BehaviorBaseline =
  mongoose.model<IBehaviorBaseline>(
    "BehaviorBaseline",
    behaviorBaselineSchema
  );
