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

export interface GraphFeatureSnapshot {
    node_count: number;
    edge_count: number;
    root_degree: number;
    mean_neighbor_degree: number;
    max_neighbor_degree: number;
    relationship_type_diversity: number;
    mean_edge_confidence: number;
    graph_density: number;
    local_clustering_coefficient: number;
    two_hop_reach: number;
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

export type GraphMLFailureReason =
    | "GRAPH_MODEL_UNAVAILABLE"
    | "GRAPH_SERVICE_UNAVAILABLE"
    | "INVALID_REQUEST"
    | "INVALID_RESPONSE"
    | "GRAPH_FEATURE_EXTRACTION_FAILED";

export interface GraphMLAnalysis {
    status: "AVAILABLE" | "UNAVAILABLE";
    reason?: GraphMLFailureReason;
    modelVersion?: string;
    prediction?: 0 | 1;
    scores?: {
        legitimate: number;
        malicious: number;
    };
    threshold?: number;
    modelStatus?: string;
    features?: GraphFeatureSnapshot;
    error?: string;
    evaluatedAt: Date;
}

export type ContextualClassificationLabel =
    | "INSUFFICIENT_DATA"
    | "LOW_RISK"
    | "SUSPICIOUS"
    | "HIGH_RISK"
    | "CONFIRMED_THREAT";

export type ContextualSignalSource =
    | "RULE_ENGINE"
    | "GRAPH"
    | "ANOMALY"
    | "ML"
    | "EVIDENCE";

export type ContextualSignalSeverity =
    | "INFO"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

export interface ContextualSignal {
    code: string;
    source: ContextualSignalSource;
    severity: ContextualSignalSeverity;
    title: string;
    description: string;
    count?: number;
    value?: number | string;
}

export interface ContextualContextSnapshot {
    ruleRiskScore: number;
    ruleRiskLevel: RiskLevel;
    evidenceCount: number;
    rootTagCount: number;
    relationshipCount: number;
    highConfidenceRelationshipCount: number;
    confirmedThreatLinks: number;
    highRiskRelatedNodes: number;
    openAnomalyCount: number;
    mlAvailable: boolean;
    mlMaliciousProbability?: number;
}

export interface ContextualClassification {
    classification: ContextualClassificationLabel;
    summary: string;
    classifierVersion: string;
    context: ContextualContextSnapshot;
    signals: ContextualSignal[];
    evaluatedAt: Date;
}

export type ExplainabilityFactorImpact =
    | "INCREASES_RISK"
    | "SUPPORTS_REVIEW"
    | "NEUTRAL"
    | "LIMITATION";

export type ExplainabilityFactorCategory =
    | "RULE_FINDING"
    | "CONTEXT_SIGNAL"
    | "DATA_COVERAGE";

export interface ExplainabilityFactor {
    code: string;
    category: ExplainabilityFactorCategory;
    source: ContextualSignalSource;
    impact: ExplainabilityFactorImpact;
    title: string;
    explanation: string;
    scoreContribution?: number;
    confidence?: number;
    evidenceCount?: number;
}

export interface ExplainabilityModelOutput {
    model: "INFRASTRUCTURE_ML" | "GRAPH_ML";
    status: "AVAILABLE" | "UNAVAILABLE";
    reason?: string;
    modelVersion?: string;
    modelStatus?: string;
    prediction?: 0 | 1;
    maliciousProbability?: number;
    threshold?: number;
    influencedClassification: boolean;
    interpretation: string;
}

export interface ExplainabilityReport {
    schemaVersion: string;
    summary: string;
    methodology: string;
    assessment: {
        confidence: number;
        level: RiskLevel;
        decision: RiskDecision;
        contextualClassification: ContextualClassificationLabel;
    };
    riskScoreBreakdown: {
        rawRulePoints: number;
        appliedRiskScore: number;
        cappedAt100: boolean;
    };
    factors: ExplainabilityFactor[];
    models: ExplainabilityModelOutput[];
    limitations: string[];
    evaluatedAt: Date;
}

export type PriorityBand =
    | "P0_IMMEDIATE"
    | "P1_URGENT"
    | "P2_HIGH"
    | "P3_NORMAL"
    | "P4_BACKLOG";

export type PriorityFactorSource =
    | "RISK_ENGINE"
    | "CONTEXT"
    | "CONFIDENCE"
    | "ALERT"
    | "RECURRENCE"
    | "FRESHNESS"
    | "GRAPH";

export type PriorityAlertSeverity =
    | "INFO"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

export interface PriorityFactor {
    code: string;
    source: PriorityFactorSource;
    title: string;
    explanation: string;
    points: number;
    maxPoints: number;
}

export interface PrioritySignalSnapshot {
    activeAlertCount: number;
    openAnomalyCount: number;
    maxOccurrences: number;
    highestSignalSeverity?: PriorityAlertSeverity;
    newestSignalAt?: Date;
}

export interface IntelligentPrioritization {
    score: number;
    band: PriorityBand;
    summary: string;
    recommendedAction: string;
    methodologyVersion: string;
    factors: PriorityFactor[];
    context: PrioritySignalSnapshot;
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
    graphAnalysis: GraphMLAnalysis;
    contextualClassification: ContextualClassification;
    explainability: ExplainabilityReport;
    prioritization: IntelligentPrioritization;
}
