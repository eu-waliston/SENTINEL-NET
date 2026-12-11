import mongoose, { Schema, Types } from "mongoose";
import type {
    MLAnalysis,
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
    mlAnalysis?: MLAnalysis;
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

const mlFeatureSnapshotSchema = new Schema(
    {
        relationship_count: { type: Number, required: true, min: 0 },
        distinct_related_nodes: { type: Number, required: true, min: 0 },
        confirmed_threat_links: { type: Number, required: true, min: 0 },
        mean_relationship_confidence: {
            type: Number,
            required: true,
            min: 0,
            max: 1
        },
        dns_record_count: { type: Number, required: true, min: 0 },
        nameserver_count: { type: Number, required: true, min: 0 },
        certificate_reuse_count: { type: Number, required: true, min: 0 },
        observation_age_days: { type: Number, required: true, min: 0 }
    },
    { _id: false }
);

const mlAnalysisSchema = new Schema<MLAnalysis>(
    {
        status: {
            type: String,
            enum: ["AVAILABLE", "UNAVAILABLE"],
            required: true
        },
        reason: {
            type: String,
            enum: [
                "MODEL_UNAVAILABLE",
                "SERVICE_UNAVAILABLE",
                "INVALID_REQUEST",
                "INVALID_RESPONSE",
                "FEATURE_EXTRACTION_FAILED"
            ]
        },
        modelVersion: { type: String },
        prediction: { type: Number, enum: [0, 1] },
        scores: {
            legitimate: { type: Number, min: 0, max: 1 },
            malicious: { type: Number, min: 0, max: 1 }
        },
        threshold: { type: Number, min: 0, max: 1 },
        modelStatus: { type: String },
        features: { type: mlFeatureSnapshotSchema },
        error: { type: String, maxlength: 300 },
        evaluatedAt: { type: Date, required: true }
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
        evaluatedAt: { type: Date, required: true },
        mlAnalysis: { type: mlAnalysisSchema }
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
