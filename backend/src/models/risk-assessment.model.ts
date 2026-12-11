import mongoose, { Schema, Types } from "mongoose";
import type {
    ContextualClassification,
    ExplainabilityFactor,
    ExplainabilityModelOutput,
    ExplainabilityReport,
    IntelligentPrioritization,
    PriorityFactor,
    PrioritySignalSnapshot,
    GraphFeatureSnapshot,
    GraphMLAnalysis,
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
    graphAnalysis?: GraphMLAnalysis;
    contextualClassification?: ContextualClassification;
    explainability?: ExplainabilityReport;
    prioritization?: IntelligentPrioritization;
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

const graphFeatureSnapshotSchema = new Schema<GraphFeatureSnapshot>(
    {
        node_count: { type: Number, required: true, min: 1 },
        edge_count: { type: Number, required: true, min: 0 },
        root_degree: { type: Number, required: true, min: 0 },
        mean_neighbor_degree: { type: Number, required: true, min: 0 },
        max_neighbor_degree: { type: Number, required: true, min: 0 },
        relationship_type_diversity: { type: Number, required: true, min: 0 },
        mean_edge_confidence: { type: Number, required: true, min: 0, max: 1 },
        graph_density: { type: Number, required: true, min: 0, max: 1 },
        local_clustering_coefficient: {
            type: Number,
            required: true,
            min: 0,
            max: 1
        },
        two_hop_reach: { type: Number, required: true, min: 0 }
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

const graphMLAnalysisSchema = new Schema<GraphMLAnalysis>(
    {
        status: {
            type: String,
            enum: ["AVAILABLE", "UNAVAILABLE"],
            required: true
        },
        reason: {
            type: String,
            enum: [
                "GRAPH_MODEL_UNAVAILABLE",
                "GRAPH_SERVICE_UNAVAILABLE",
                "INVALID_REQUEST",
                "INVALID_RESPONSE",
                "GRAPH_FEATURE_EXTRACTION_FAILED"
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
        features: { type: graphFeatureSnapshotSchema },
        error: { type: String, maxlength: 300 },
        evaluatedAt: { type: Date, required: true }
    },
    { _id: false }
);

const contextualSignalSchema = new Schema(
    {
        code: { type: String, required: true },
        source: {
            type: String,
            enum: ["RULE_ENGINE", "GRAPH", "ANOMALY", "ML", "EVIDENCE"],
            required: true
        },
        severity: {
            type: String,
            enum: ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
            required: true
        },
        title: { type: String, required: true },
        description: { type: String, required: true },
        count: { type: Number, min: 0 },
        value: { type: Schema.Types.Mixed }
    },
    { _id: false }
);

const contextualClassificationSchema = new Schema<ContextualClassification>(
    {
        classification: {
            type: String,
            enum: [
                "INSUFFICIENT_DATA",
                "LOW_RISK",
                "SUSPICIOUS",
                "HIGH_RISK",
                "CONFIRMED_THREAT"
            ],
            required: true
        },
        summary: { type: String, required: true },
        classifierVersion: { type: String, required: true },
        context: {
            ruleRiskScore: { type: Number, required: true, min: 0, max: 100 },
            ruleRiskLevel: {
                type: String,
                enum: ["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
                required: true
            },
            evidenceCount: { type: Number, required: true, min: 0 },
            rootTagCount: { type: Number, required: true, min: 0 },
            relationshipCount: { type: Number, required: true, min: 0 },
            highConfidenceRelationshipCount: { type: Number, required: true, min: 0 },
            confirmedThreatLinks: { type: Number, required: true, min: 0 },
            highRiskRelatedNodes: { type: Number, required: true, min: 0 },
            openAnomalyCount: { type: Number, required: true, min: 0 },
            mlAvailable: { type: Boolean, required: true },
            mlMaliciousProbability: { type: Number, min: 0, max: 1 }
        },
        signals: { type: [contextualSignalSchema], default: [] },
        evaluatedAt: { type: Date, required: true }
    },
    { _id: false }
);

const explainabilityFactorSchema = new Schema<ExplainabilityFactor>(
    {
        code: { type: String, required: true },
        category: {
            type: String,
            enum: ["RULE_FINDING", "CONTEXT_SIGNAL", "DATA_COVERAGE"],
            required: true
        },
        source: {
            type: String,
            enum: ["RULE_ENGINE", "GRAPH", "ANOMALY", "ML", "EVIDENCE"],
            required: true
        },
        impact: {
            type: String,
            enum: ["INCREASES_RISK", "SUPPORTS_REVIEW", "NEUTRAL", "LIMITATION"],
            required: true
        },
        title: { type: String, required: true },
        explanation: { type: String, required: true },
        scoreContribution: { type: Number, min: 0 },
        confidence: { type: Number, min: 0, max: 1 },
        evidenceCount: { type: Number, min: 0 }
    },
    { _id: false }
);

const explainabilityModelOutputSchema = new Schema<ExplainabilityModelOutput>(
    {
        model: {
            type: String,
            enum: ["INFRASTRUCTURE_ML", "GRAPH_ML"],
            required: true
        },
        status: {
            type: String,
            enum: ["AVAILABLE", "UNAVAILABLE"],
            required: true
        },
        reason: { type: String },
        modelVersion: { type: String },
        modelStatus: { type: String },
        prediction: { type: Number, enum: [0, 1] },
        maliciousProbability: { type: Number, min: 0, max: 1 },
        threshold: { type: Number, min: 0, max: 1 },
        influencedClassification: { type: Boolean, required: true },
        interpretation: { type: String, required: true }
    },
    { _id: false }
);

const explainabilitySchema = new Schema<ExplainabilityReport>(
    {
        schemaVersion: { type: String, required: true },
        summary: { type: String, required: true },
        methodology: { type: String, required: true },
        assessment: {
            confidence: { type: Number, required: true, min: 0, max: 1 },
            level: {
                type: String,
                enum: ["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
                required: true
            },
            decision: {
                type: String,
                enum: ["INSUFFICIENT_DATA", "MONITOR", "REVIEW", "BLOCK_CANDIDATE"],
                required: true
            },
            contextualClassification: {
                type: String,
                enum: [
                    "INSUFFICIENT_DATA",
                    "LOW_RISK",
                    "SUSPICIOUS",
                    "HIGH_RISK",
                    "CONFIRMED_THREAT"
                ],
                required: true
            }
        },
        riskScoreBreakdown: {
            rawRulePoints: { type: Number, required: true, min: 0 },
            appliedRiskScore: { type: Number, required: true, min: 0, max: 100 },
            cappedAt100: { type: Boolean, required: true }
        },
        factors: { type: [explainabilityFactorSchema], default: [] },
        models: { type: [explainabilityModelOutputSchema], default: [] },
        limitations: { type: [String], default: [] },
        evaluatedAt: { type: Date, required: true }
    },
    { _id: false }
);

const priorityFactorSchema = new Schema<PriorityFactor>(
    {
        code: { type: String, required: true },
        source: {
            type: String,
            enum: [
                "RISK_ENGINE",
                "CONTEXT",
                "CONFIDENCE",
                "ALERT",
                "RECURRENCE",
                "FRESHNESS",
                "GRAPH"
            ],
            required: true
        },
        title: { type: String, required: true },
        explanation: { type: String, required: true },
        points: { type: Number, required: true, min: 0 },
        maxPoints: { type: Number, required: true, min: 0 }
    },
    { _id: false }
);

const prioritySignalSnapshotSchema = new Schema<PrioritySignalSnapshot>(
    {
        activeAlertCount: { type: Number, required: true, min: 0 },
        openAnomalyCount: { type: Number, required: true, min: 0 },
        maxOccurrences: { type: Number, required: true, min: 0 },
        highestSignalSeverity: {
            type: String,
            enum: ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"]
        },
        newestSignalAt: { type: Date }
    },
    { _id: false }
);

const intelligentPrioritizationSchema = new Schema<IntelligentPrioritization>(
    {
        score: { type: Number, required: true, min: 0, max: 100 },
        band: {
            type: String,
            enum: [
                "P0_IMMEDIATE",
                "P1_URGENT",
                "P2_HIGH",
                "P3_NORMAL",
                "P4_BACKLOG"
            ],
            required: true
        },
        summary: { type: String, required: true },
        recommendedAction: { type: String, required: true },
        methodologyVersion: { type: String, required: true },
        factors: { type: [priorityFactorSchema], default: [] },
        context: {
            type: prioritySignalSnapshotSchema,
            required: true
        },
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
        mlAnalysis: { type: mlAnalysisSchema },
        graphAnalysis: { type: graphMLAnalysisSchema },
        contextualClassification: { type: contextualClassificationSchema },
        explainability: { type: explainabilitySchema },
        prioritization: { type: intelligentPrioritizationSchema }
    },
    { timestamps: true }
);

riskAssessmentSchema.index({
    infrastructureId: 1,
    evaluatedAt: -1
});

riskAssessmentSchema.index({
    "prioritization.score": -1,
    evaluatedAt: -1
});

export const RiskAssessment =
    mongoose.models.RiskAssessment ??
    mongoose.model<IRiskAssessment>(
        "RiskAssessment",
        riskAssessmentSchema
    );
