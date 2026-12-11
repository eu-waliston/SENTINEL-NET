import type { Types } from "mongoose";

export type RiskLevel =
    | "UNKNOWN"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

export type RiskDecision =
    | "INSUFFICIENT_DATA"
    | "MONITOR"
    | "REVIEW"
    | "BLOCK_CANDIDATE";

export interface RiskFinding {
    code: string;
    title: string;
    description: string;
    points: number;
    confidence: number;
    evidenceIds: string[];
}

export interface MLFeatureSnapshot {
    relationship_count: number;
    distinct_related_nodes: number;
    confirmed_threat_links: number;
    mean_relationship_confidence: number;
    dns_record_count: number;
    nameserver_count: number;
    certificate_reuse_count: number;
    observation_age_days: number;
}

export type MLFailureReason =
    | "MODEL_UNAVAILABLE"
    | "SERVICE_UNAVAILABLE"
    | "INVALID_REQUEST"
    | "INVALID_RESPONSE"
    | "FEATURE_EXTRACTION_FAILED";

export interface MLAnalysis {
    status: "AVAILABLE" | "UNAVAILABLE";
    reason?: MLFailureReason;
    modelVersion?: string;
    prediction?: 0 | 1;
    scores?: {
        legitimate: number;
        malicious: number;
    };
    threshold?: number;
    modelStatus?: string;
    features?: MLFeatureSnapshot;
    error?: string;
    evaluatedAt: Date;
}

export interface RiskAssessmentResult {
    infrastructureId: Types.ObjectId;
    riskScore: number;
    confidence: number;
    level: RiskLevel;
    decision: RiskDecision;
    reasons: RiskFinding[];
    evaluatedAt: Date;
    rulesVersion: string;
    mlAnalysis: MLAnalysis;
}
