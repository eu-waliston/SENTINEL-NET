import mongoose, { Schema, Document } from "mongoose";

export interface IInfrastructureObservation extends Document {
  infrastructureId: mongoose.Types.ObjectId;
  source: string;
  observedAt: Date;
  records: {
    type: string;
    value: string;
    ttl?: string;
  }[];
}

const infrastructureObservationSchema =
  new Schema<IInfrastructureObservation>(
    {
      infrastructureId: {
        type: Schema.Types.ObjectId,
        ref: "Infrastructure",
        required: true,
        index: true
      },

      source: {
        type: String,
        required: true
      },

      observedAt: {
        type: Date,
        required: true,
        index: true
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
            },
            ttl: String
          }
        ],
        default: []
      }
    },
    {
      timestamps: true
    }
  );

infrastructureObservationSchema.index({
  infrastructureId: 1,
  observedAt: -1
});

export const InfrastructureObservation =
  mongoose.model<IInfrastructureObservation>(
    "InfrastructureObservation",
    infrastructureObservationSchema
  );
