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

export interface RiskAssessmentResult {
    infrastructureId: Types.ObjectId;
    riskScore: number;
    confidence: number;
    level: RiskLevel;
    decision: RiskDecision;
    reasons: RiskFinding[];
    evaluatedAt: Date;
    rulesVersion: string;
}