import type {
  ContextualClassification,
  IntelligentPrioritization,
  PriorityAlertSeverity,
  PriorityFactor,
  PrioritySignalSnapshot,
  RiskDecision
} from "./risk.types.js";

export interface PriorityAlertInput {
  severity: PriorityAlertSeverity;
  occurrences: number;
  lastDetectedAt: Date;
}

export interface PriorityAnomalyInput {
  category: string;
  occurrences: number;
  lastDetectedAt: Date;
}

export interface IntelligentPrioritizationInput {
  riskScore: number;
  confidence: number;
  decision: RiskDecision;
  contextualClassification: ContextualClassification;
  alerts: PriorityAlertInput[];
  anomalies: PriorityAnomalyInput[];
  evaluatedAt?: Date;
}

const METHODOLOGY_VERSION = "1.0.0";

const SEVERITY_RANK: Record<PriorityAlertSeverity, number> = {
  INFO: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
  CRITICAL: 5
};

const SEVERITY_POINTS: Record<PriorityAlertSeverity, number> = {
  INFO: 1,
  LOW: 4,
  MEDIUM: 8,
  HIGH: 12,
  CRITICAL: 15
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundPoints(value: number): number {
  return Number(value.toFixed(2));
}

function validDate(value: Date): Date | null {
  const date = new Date(value.getTime());
  return Number.isFinite(date.getTime()) ? date : null;
}

function severityForAnomaly(category: string): PriorityAlertSeverity {
  switch (category) {
    case "TEMPORAL_ACTIVITY_BURST":
      return "HIGH";
    case "RELATIONSHIP_ADDED":
      return "LOW";
    case "TEMPORAL_UNUSUAL_SILENCE":
    case "INFRASTRUCTURE_METADATA_CHANGED":
    case "RELATIONSHIP_REMOVED":
    case "NEW_INFRASTRUCTURE":
    default:
      return "MEDIUM";
  }
}

function highestSeverity(
  alerts: PriorityAlertInput[],
  anomalies: PriorityAnomalyInput[]
): PriorityAlertSeverity | undefined {
  const severities = [
    ...alerts.map((alert) => alert.severity),
    ...(!alerts.length
      ? anomalies.map((anomaly) => severityForAnomaly(anomaly.category))
      : [])
  ];

  return severities.sort(
    (left, right) => SEVERITY_RANK[right] - SEVERITY_RANK[left]
  )[0];
}

function maxOccurrences(
  alerts: PriorityAlertInput[],
  anomalies: PriorityAnomalyInput[]
): number {
  return Math.max(
    0,
    ...alerts.map((item) => clamp(item.occurrences, 0, 1_000_000)),
    ...anomalies.map((item) => clamp(item.occurrences, 0, 1_000_000))
  );
}

function newestSignalDate(
  alerts: PriorityAlertInput[],
  anomalies: PriorityAnomalyInput[]
): Date | undefined {
  const dates = [
    ...alerts.map((item) => validDate(item.lastDetectedAt)),
    ...anomalies.map((item) => validDate(item.lastDetectedAt))
  ].filter((value): value is Date => value !== null);

  return dates.sort((left, right) => right.getTime() - left.getTime())[0];
}

function contextualPoints(
  classification: ContextualClassification["classification"]
): number {
  switch (classification) {
    case "CONFIRMED_THREAT":
      return 20;
    case "HIGH_RISK":
      return 16;
    case "SUSPICIOUS":
      return 10;
    case "LOW_RISK":
      return 3;
    case "INSUFFICIENT_DATA":
    default:
      return 0;
  }
}

function graphImpactPoints(
  context: ContextualClassification["context"]
): number {
  if (context.confirmedThreatLinks > 0) return 5;
  if (context.highRiskRelatedNodes >= 2) return 4;
  if (context.highRiskRelatedNodes > 0) return 3;
  if (context.relationshipCount >= 5) return 2;
  if (context.relationshipCount > 0) return 1;
  return 0;
}

function freshnessPoints(
  newestSignalAt: Date | undefined,
  evaluatedAt: Date
): number {
  if (!newestSignalAt) return 0;

  const ageHours = Math.max(
    0,
    evaluatedAt.getTime() - newestSignalAt.getTime()
  ) / 3_600_000;

  if (ageHours <= 1) return 5;
  if (ageHours <= 24) return 4;
  if (ageHours <= 72) return 2;
  if (ageHours <= 168) return 1;
  return 0;
}

function getBand(
  score: number,
  decision: RiskDecision,
  classification: ContextualClassification["classification"]
): IntelligentPrioritization["band"] {
  if (
    decision === "BLOCK_CANDIDATE" ||
    classification === "CONFIRMED_THREAT" ||
    score >= 85
  ) {
    return "P0_IMMEDIATE";
  }
  if (score >= 60) return "P1_URGENT";
  if (score >= 40) return "P2_HIGH";
  if (score >= 20) return "P3_NORMAL";
  return "P4_BACKLOG";
}

function actionForBand(
  band: IntelligentPrioritization["band"]
): { summary: string; action: string } {
  switch (band) {
    case "P0_IMMEDIATE":
      return {
        summary: "Immediate analyst attention is required.",
        action: "Validate the evidence immediately and escalate through the incident-response process. Blocking is not automatic."
      };
    case "P1_URGENT":
      return {
        summary: "This infrastructure should be reviewed ahead of the standard queue.",
        action: "Prioritize analyst review, verify related infrastructure and confirm whether containment is warranted."
      };
    case "P2_HIGH":
      return {
        summary: "This infrastructure has elevated review priority.",
        action: "Review the strongest findings and contextual signals during the current investigation cycle."
      };
    case "P3_NORMAL":
      return {
        summary: "This infrastructure belongs in the standard analyst queue.",
        action: "Review during normal triage and monitor for new evidence or recurring anomalies."
      };
    case "P4_BACKLOG":
    default:
      return {
        summary: "No strong urgency indicators are currently available.",
        action: "Keep under monitoring and reassess when new evidence or alerts arrive."
      };
  }
}

function factor(
  code: string,
  source: PriorityFactor["source"],
  title: string,
  explanation: string,
  points: number,
  maxPoints: number
): PriorityFactor {
  return {
    code,
    source,
    title,
    explanation,
    points: roundPoints(clamp(points, 0, maxPoints)),
    maxPoints
  };
}

export function buildIntelligentPrioritization(
  input: IntelligentPrioritizationInput
): IntelligentPrioritization {
  const evaluatedAt = input.evaluatedAt ?? new Date();
  const context = input.contextualClassification.context;
  const severity = highestSeverity(input.alerts, input.anomalies);
  const occurrences = maxOccurrences(input.alerts, input.anomalies);
  const newestSignalAt = newestSignalDate(input.alerts, input.anomalies);

  const riskPoints = clamp(input.riskScore, 0, 100) * 0.35;
  const contextualScore = contextualPoints(
    input.contextualClassification.classification
  );
  const confidencePoints = clamp(input.confidence, 0, 1) * 10;
  const severityPoints = severity ? SEVERITY_POINTS[severity] : 0;
  const recurrencePoints = Math.min(10, occurrences);
  const recentnessPoints = freshnessPoints(newestSignalAt, evaluatedAt);
  const graphPoints = graphImpactPoints(context);

  const factors: PriorityFactor[] = [
    factor(
      "RISK_SCORE",
      "RISK_ENGINE",
      "Rule-based risk score",
      `The risk score of ${Math.round(clamp(input.riskScore, 0, 100))}/100 contributes up to 35 priority points.`,
      riskPoints,
      35
    ),
    factor(
      "CONTEXTUAL_CLASSIFICATION",
      "CONTEXT",
      "Contextual classification",
      `The ${input.contextualClassification.classification} classification contributes ${contextualScore} of 20 points.`,
      contextualScore,
      20
    ),
    factor(
      "FINDING_CONFIDENCE",
      "CONFIDENCE",
      "Rule finding confidence",
      "Uses the mean confidence of active rule findings. This is not a calibrated probability.",
      confidencePoints,
      10
    ),
    factor(
      "ALERT_SEVERITY",
      "ALERT",
      "Highest active signal severity",
      severity
        ? `The highest active alert/anomaly severity is ${severity}.`
        : "No active alert or open anomaly contributes severity points.",
      severityPoints,
      15
    ),
    factor(
      "SIGNAL_RECURRENCE",
      "RECURRENCE",
      "Signal recurrence",
      `The highest occurrence count among active alerts and open anomalies is ${occurrences}; recurrence contributes up to 10 points.`,
      recurrencePoints,
      10
    ),
    factor(
      "SIGNAL_FRESHNESS",
      "FRESHNESS",
      "Signal freshness",
      newestSignalAt
        ? `The newest active alert/anomaly was detected at ${newestSignalAt.toISOString()}.`
        : "No active signal timestamp is available.",
      recentnessPoints,
      5
    ),
    factor(
      "GRAPH_IMPACT",
      "GRAPH",
      "Infrastructure relationship impact",
      context.confirmedThreatLinks > 0
        ? `${context.confirmedThreatLinks} confirmed threat relationship(s) are present.`
        : context.highRiskRelatedNodes > 0
          ? `${context.highRiskRelatedNodes} high-risk related infrastructure node(s) are present.`
          : `${context.relationshipCount} relationship(s) are present; this is a structural spread proxy, not business criticality.`,
      graphPoints,
      5
    )
  ];

  const score = roundPoints(
    Math.min(100, factors.reduce((total, item) => total + item.points, 0))
  );
  const band = getBand(
    score,
    input.decision,
    input.contextualClassification.classification
  );
  const recommendation = actionForBand(band);

  const priorityContext: PrioritySignalSnapshot = {
    activeAlertCount: input.alerts.length,
    openAnomalyCount: input.anomalies.length,
    maxOccurrences: occurrences,
    ...(severity ? { highestSignalSeverity: severity } : {}),
    ...(newestSignalAt ? { newestSignalAt } : {})
  };

  return {
    score,
    band,
    summary: recommendation.summary,
    recommendedAction: recommendation.action,
    methodologyVersion: METHODOLOGY_VERSION,
    factors,
    context: priorityContext,
    evaluatedAt
  };
}
