import type {
  ContextualClassificationLabel,
  ExplainabilityReport,
  GraphMLAnalysis,
  IntelligentPrioritization,
  MLAnalysis,
  RiskDecision,
  RiskFinding,
  RiskLevel
} from "./risk.types.js";

export interface AnalystEvidenceInput {
  source: string;
  type: string;
  collectedAt: Date;
}

export interface AnalystAlertInput {
  title: string;
  description: string;
  severity: "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "UNREAD" | "READ" | "RESOLVED";
  occurrences: number;
  lastDetectedAt: Date;
}

export interface AnalystAnomalyInput {
  category: string;
  title: string;
  description: string;
  status: "OPEN" | "REVIEWED" | "RESOLVED";
  occurrences: number;
  lastDetectedAt: Date;
  addedCount: number;
  removedCount: number;
}

export interface AnalystRelationshipInput {
  type: string;
  confidence: number;
  direction: "OUTGOING" | "INCOMING";
  relatedInfrastructure: {
    id: string;
    type: string;
    value: string;
    riskScore: number;
    tags: string[];
  };
}

export interface AnalystAssistantInput {
  infrastructure: {
    id: string;
    type: string;
    value: string;
    riskScore: number;
    tags: string[];
    firstSeen: Date;
    lastSeen: Date;
    evidence: AnalystEvidenceInput[];
  };
  assessment: {
    riskScore: number;
    confidence: number;
    level: RiskLevel;
    decision: RiskDecision;
    reasons: RiskFinding[];
    evaluatedAt: Date;
    contextualClassification?: {
      classification: ContextualClassificationLabel;
      summary: string;
      signals: Array<{
        code: string;
        source: string;
        severity: string;
        title: string;
        description: string;
      }>;
    };
    explainability?: ExplainabilityReport;
    prioritization?: IntelligentPrioritization;
    mlAnalysis?: MLAnalysis;
    graphAnalysis?: GraphMLAnalysis;
  };
  alerts: AnalystAlertInput[];
  anomalies: AnalystAnomalyInput[];
  relationships: AnalystRelationshipInput[];
  generatedAt?: Date;
}

export type AnalystRecommendationPriority = "IMMEDIATE" | "HIGH" | "NORMAL" | "LOW";

export interface AnalystRecommendation {
  id: string;
  priority: AnalystRecommendationPriority;
  title: string;
  rationale: string;
  action: string;
  source: string;
}

const SEVERITY_WEIGHT = {
  INFO: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
  CRITICAL: 5
} as const;

function safeDate(value: Date): Date | undefined {
  const date = new Date(value.getTime());
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function recommendationsFor(input: AnalystAssistantInput): AnalystRecommendation[] {
  const recommendations: AnalystRecommendation[] = [];
  const assessment = input.assessment;
  const criticalAlerts = input.alerts.filter(
    (alert) => alert.status !== "RESOLVED" && alert.severity === "CRITICAL"
  );
  const highAlerts = input.alerts.filter(
    (alert) => alert.status !== "RESOLVED" && alert.severity === "HIGH"
  );
  const openAnomalies = input.anomalies.filter(
    (anomaly) => anomaly.status === "OPEN"
  );
  const highRiskNeighbors = input.relationships.filter(
    (relationship) => relationship.relatedInfrastructure.riskScore >= 65
  );

  if (
    assessment.decision === "BLOCK_CANDIDATE" ||
    assessment.contextualClassification?.classification === "CONFIRMED_THREAT"
  ) {
    recommendations.push({
      id: "validate-threat-and-escalate",
      priority: "IMMEDIATE",
      title: "Validate the threat and escalate",
      rationale: "The current assessment marks this infrastructure as a block candidate or confirmed threat.",
      action: "Verify the underlying evidence and related indicators, then follow the organization's incident-response approval process. This assistant does not execute blocks.",
      source: "RISK_ASSESSMENT"
    });
  }

  if (criticalAlerts.length || highAlerts.length) {
    recommendations.push({
      id: "triage-severe-alerts",
      priority: criticalAlerts.length ? "IMMEDIATE" : "HIGH",
      title: "Triage high-severity alerts",
      rationale: `${criticalAlerts.length} critical and ${highAlerts.length} high active alert(s) require review.`,
      action: "Inspect alert descriptions and timestamps, validate the underlying anomaly, and correlate with recent infrastructure changes.",
      source: "ALERTS"
    });
  }

  if (openAnomalies.length) {
    recommendations.push({
      id: "review-open-anomalies",
      priority: "HIGH",
      title: "Review open infrastructure anomalies",
      rationale: `${openAnomalies.length} open anomaly/anomalies are associated with this asset.`,
      action: "Compare the added and removed values with the previous observation and confirm whether the change is expected.",
      source: "ANOMALIES"
    });
  }

  if (highRiskNeighbors.length) {
    recommendations.push({
      id: "investigate-high-risk-neighbors",
      priority: "HIGH",
      title: "Investigate high-risk related infrastructure",
      rationale: `${highRiskNeighbors.length} related node(s) have a stored risk score of at least 65.`,
      action: "Review each relationship's type and confidence, then assess whether the related nodes share relevant evidence or infrastructure.",
      source: "RELATIONSHIPS"
    });
  }

  if (
    assessment.mlAnalysis?.status === "UNAVAILABLE" ||
    assessment.graphAnalysis?.status === "UNAVAILABLE"
  ) {
    recommendations.push({
      id: "account-for-model-availability",
      priority: "NORMAL",
      title: "Account for unavailable ML analysis",
      rationale: "One or more model analyses were unavailable for this assessment.",
      action: "Base the current decision on the available rule, evidence and graph context. Do not interpret a missing model result as a benign prediction.",
      source: "MODEL_STATUS"
    });
  }

  if (input.infrastructure.evidence.length === 0) {
    recommendations.push({
      id: "collect-supporting-evidence",
      priority: "HIGH",
      title: "Collect supporting evidence",
      rationale: "No evidence records are attached to this infrastructure.",
      action: "Run the available intelligence collectors and reassess after evidence has been stored.",
      source: "EVIDENCE_COVERAGE"
    });
  }

  if (!recommendations.length) {
    recommendations.push({
      id: "continue-monitoring",
      priority: "LOW",
      title: "Continue monitoring",
      rationale: "No immediate response trigger was identified in the stored assessment context.",
      action: "Monitor for new observations, alerts or relationship changes and rerun the risk assessment when material evidence arrives.",
      source: "ASSESSMENT_CONTEXT"
    });
  }

  const priorityOrder: Record<AnalystRecommendationPriority, number> = {
    IMMEDIATE: 0,
    HIGH: 1,
    NORMAL: 2,
    LOW: 3
  };

  return recommendations.sort(
    (left, right) => priorityOrder[left.priority] - priorityOrder[right.priority]
  );
}

export function buildAnalystAssistantBrief(
  input: AnalystAssistantInput
) {
  const generatedAt = input.generatedAt ?? new Date();
  const assessment = input.assessment;
  const activeAlerts = input.alerts.filter(
    (alert) => alert.status !== "RESOLVED"
  );
  const openAnomalies = input.anomalies.filter(
    (anomaly) => anomaly.status === "OPEN"
  );
  const classification =
    assessment.contextualClassification?.classification ?? "INSUFFICIENT_DATA";
  const priority = assessment.prioritization;
  const recommendations = recommendationsFor(input);
  const latestEvidenceAt = input.infrastructure.evidence
    .map((evidence) => safeDate(evidence.collectedAt))
    .filter((date): date is Date => Boolean(date))
    .sort((left, right) => right.getTime() - left.getTime())[0];

  const severityCounts = activeAlerts.reduce(
    (counts, alert) => {
      counts[alert.severity] += 1;
      return counts;
    },
    { INFO: 0, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 }
  );

  const relatedHighRisk = input.relationships.filter(
    (relationship) => relationship.relatedInfrastructure.riskScore >= 65
  );

  const summary = [
    `${input.infrastructure.type} ${input.infrastructure.value} has a rule-based risk score of ${assessment.riskScore}/100 (${assessment.level}).`,
    `Contextual classification: ${classification.replaceAll("_", " ")}.`,
    priority
      ? `Operational priority: ${priority.band} (${priority.score}/100).`
      : "No stored operational-priority snapshot is available.",
    `${activeAlerts.length} active alert(s), ${openAnomalies.length} open anomaly/anomalies and ${input.relationships.length} direct relationship(s) were found in the current context.`
  ].join(" ");

  const limitations = unique([
    "This is a deterministic, evidence-grounded analyst assistant. It does not use a generative language model.",
    "Recommendations are triage guidance and do not replace analyst validation or incident-response policy.",
    "The stored risk confidence is not a calibrated probability of malicious activity.",
    ...(assessment.mlAnalysis?.status === "UNAVAILABLE"
      ? ["Infrastructure ML analysis was unavailable for this assessment."]
      : []),
    ...(assessment.graphAnalysis?.status === "UNAVAILABLE"
      ? ["Graph ML analysis was unavailable for this assessment."]
      : []),
    ...(input.infrastructure.evidence.length === 0
      ? ["No evidence records were attached to the infrastructure when this brief was generated."]
      : []),
    ...(input.relationships.length === 0
      ? ["No direct infrastructure relationships were found in the current graph query."]
      : [])
  ]);

  return {
    assistant: {
      name: "SentinelNet Analyst Assistant",
      mode: "RULE_BASED",
      generativeModelUsed: false,
      schemaVersion: "1.0.0"
    },
    generatedAt,
    summary,
    infrastructure: input.infrastructure,
    assessment: {
      riskScore: assessment.riskScore,
      confidence: assessment.confidence,
      level: assessment.level,
      decision: assessment.decision,
      contextualClassification: classification,
      evaluatedAt: assessment.evaluatedAt,
      reasons: assessment.reasons,
      contextualSignals: assessment.contextualClassification?.signals ?? [],
      explainability: assessment.explainability,
      prioritization: assessment.prioritization,
      mlAnalysis: assessment.mlAnalysis,
      graphAnalysis: assessment.graphAnalysis
    },
    intelligenceSnapshot: {
      evidenceCount: input.infrastructure.evidence.length,
      evidenceSources: unique(input.infrastructure.evidence.map((item) => item.source)),
      evidenceTypes: unique(input.infrastructure.evidence.map((item) => item.type)),
      latestEvidenceAt,
      activeAlertCount: activeAlerts.length,
      alertSeverityCounts: severityCounts,
      openAnomalyCount: openAnomalies.length,
      relationshipCount: input.relationships.length,
      highRiskRelatedNodeCount: relatedHighRisk.length,
      relatedHighRiskInfrastructure: relatedHighRisk.map(
        (relationship) => relationship.relatedInfrastructure
      )
    },
    alerts: [...activeAlerts]
      .sort((left, right) => SEVERITY_WEIGHT[right.severity] - SEVERITY_WEIGHT[left.severity])
      .slice(0, 20),
    anomalies: openAnomalies.slice(0, 20),
    relationships: [...input.relationships]
      .sort((left, right) => right.confidence - left.confidence)
      .slice(0, 30),
    findings: assessment.reasons,
    recommendations,
    investigationChecklist: recommendations.map((recommendation) => ({
      id: recommendation.id,
      task: recommendation.action,
      priority: recommendation.priority,
      completed: false
    })),
    limitations
  };
}
