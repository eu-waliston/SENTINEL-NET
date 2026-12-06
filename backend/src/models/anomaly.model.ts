import mongoose, { Document, Schema } from "mongoose";

export type AnomalyStatus = "OPEN" | "REVIEWED" | "RESOLVED";

export interface AnomalyChange {
    type: string;
    value: string;
}

export interface IAnomaly extends Document {
    infrastructureId: mongoose.Types.ObjectId;
    category: string;
    title: string;
    description: string;
    fingerprint: string;

    changes: {
        added: AnomalyChange[];
        removed: AnomalyChange[];
    };

    status: AnomalyStatus;
    firstDetectedAt: Date;
    lastDetectedAt: Date;
    occurrences: number;
}

const anomalyChangeSchema = new Schema<AnomalyChange>(
    {
        type: {
            type: String,
            required: true
        },
        value: {
            type: String,
            required: true
        }
    },
    {
        _id: false
    }
);

const anomalySchema = new Schema<IAnomaly>(
    {
        infrastructureId: {
            type: Schema.Types.ObjectId,
            ref: "Infrastructure",
            required: true,
            index: true
        },

        category: {
            type: String,
            required: true,
            default: "DNS_CHANGE"
        },

        title: {
            type: String,
            required: true
        },

        description: {
            type: String,
            required: true
        },

        fingerprint: {
            type: String,
            required: true
        },

        changes: {
            added: {
                type: [anomalyChangeSchema],
                default: []
            },
            removed: {
                type: [anomalyChangeSchema],
                default: []
            }
        },

        status: {
            type: String,
            enum: ["OPEN", "REVIEWED", "RESOLVED"],
            default: "OPEN"
        },

        firstDetectedAt: {
            type: Date,
            required: true
        },

        lastDetectedAt: {
            type: Date,
            required: true
        },

        occurrences: {
            type: Number,
            default: 1,
            min: 1
        }
    },
    {
        timestamps: true
    }
);

anomalySchema.index(
    {
        infrastructureId: 1,
        fingerprint: 1
    },
    {
        unique: true
    }
);

export const Anomaly =
    mongoose.models.Anomaly ||
    mongoose.model<IAnomaly>("Anomaly", anomalySchema);