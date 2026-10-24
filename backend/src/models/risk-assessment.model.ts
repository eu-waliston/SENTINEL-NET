
import mongoose, { Schema, Types } from "mongoose";
import type {
    RiskDecision,
    RiskFinding,
    RiskLevel
} from "../risk/risk.types.js";

export interface IRiskAssessment {
    infrastructureId: Types.ObjectId;
    riskScore: number;
    confidence: number;
    level: RiskLevel;
    decision: RiskDecision;
    reasons: RiskFinding[];
    rulesVersion: string;
    evaluatedAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

const riskFindingSchema = new Schema<RiskFinding>(
    {
        code: { type: String, required: true },
        title: { type: String, required: true },
        description: { type: String, required: true },
        points: { type: Number, required: true, min: 0 },
        confidence: {
            type: Number,
            required: true,
            min: 0,
            max: 1
        },
        evidenceIds: { type: [String], default: [] }
    },
    { _id: false }
);

const riskAssessmentSchema = new Schema<IRiskAssessment>(
    {
        infrastructureId: {
            type: Schema.Types.ObjectId,
            ref: "Infrastructure",
            required: true,
            index: true
        },
        riskScore: {
            type: Number,
            required: true,
            min: 0,
            max: 100
        },
        confidence: {
            type: Number,
            required: true,
            min: 0,
            max: 1
        },
        level: {
            type: String,
            enum: ["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
            required: true
        },
        decision: {
            type: String,
            enum: [
                "INSUFFICIENT_DATA",
                "MONITOR",
                "REVIEW",
                "BLOCK_CANDIDATE"
            ],
            required: true
        },
        reasons: { type: [riskFindingSchema], default: [] },
        rulesVersion: { type: String, required: true },
        evaluatedAt: { type: Date, required: true }
    },
    { timestamps: true }
);

riskAssessmentSchema.index({
    infrastructureId: 1,
    evaluatedAt: -1
});

export const RiskAssessment =
    mongoose.models.RiskAssessment ??
    mongoose.model<IRiskAssessment>(
        "RiskAssessment",
        riskAssessmentSchema
    );
