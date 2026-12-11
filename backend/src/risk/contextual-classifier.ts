import type {
  ContextualClassification,
  ContextualClassificationLabel,
  ContextualSignal,
  MLAnalysis,
  GraphMLAnalysis,
  RiskFinding,
  RiskLevel
} from "./risk.types.js";

const CLASSIFIER_VERSION = "1.0.0";
const HIGH_CONFIDENCE_THRESHOLD = 0.8;
const VALIDATED_ML_THRESHOLD = 0.8;

export interface ContextualRelationshipInput {
  relatedNodeId?: string;
  confidence: number;
  confirmedThreat: boolean;
  relatedRiskScore?: number;
  relatedTags?: string[];
}

export interface ContextualAnomalyInput {
  category: string;
  occurrences: number;
}

export interface ContextualClassificationInput {
  riskScore: number;
  riskLevel: RiskLevel;
  findings: RiskFinding[];
  rootTags: string[];
  evidenceCount: number;
  relationships: ContextualRelationshipInput[];
  openAnomalies: ContextualAnomalyInput[];
  mlAnalysis?: MLAnalysis;
  graphAnalysis?: GraphMLAnalysis;
  evaluatedAt?: Date;
}

function hasConfirmedThreatTag(tags: string[]): boolean {
  return tags.some((tag) => tag.trim().toLowerCase() === "confirmed-threat");
}

function classify(
  input: ContextualClassificationInput,
  context: ContextualClassification["context"],
  validatedMaliciousSignal: boolean
): ContextualClassificationLabel {
  const hasObservedData =
    context.evidenceCount > 0 ||
    context.rootTagCount > 0 ||
    context.relationshipCount > 0 ||
    context.openAnomalyCount > 0 ||
    (input.mlAnalysis?.features?.dns_record_count ?? 0) > 0 ||
    (input.mlAnalysis?.features?.nameserver_count ?? 0) > 0;

  if (!hasObservedData) return "INSUFFICIENT_DATA";

  if (
    hasConfirmedThreatTag(input.rootTags) ||
    context.confirmedThreatLinks > 0
  ) {
    return "CONFIRMED_THREAT";
  }

  if (
    input.riskLevel === "HIGH" ||
    input.riskLevel === "CRITICAL" ||
    input.riskScore >= 65 ||
    (context.highRiskRelatedNodes >= 2 && context.openAnomalyCount > 0)
  ) {
    return "HIGH_RISK";
  }

  if (
    input.riskScore >= 35 ||
    context.openAnomalyCount > 0 ||
    context.highRiskRelatedNodes > 0 ||
    validatedMaliciousSignal
  ) {
    return "SUSPICIOUS";
  }

  return "LOW_RISK";
}

function buildSummary(
  classification: ContextualClassificationLabel
): string {
  switch (classification) {
    case "INSUFFICIENT_DATA":
      return "There is not enough observed evidence to classify this infrastructure.";
    case "LOW_RISK":
      return "Observed context is available, but no significant risk indicators were identified.";
    case "SUSPICIOUS":
      return "One or more contextual indicators require analyst review.";
    case "HIGH_RISK":
      return "Multiple or strong risk indicators place this infrastructure at high priority.";
    case "CONFIRMED_THREAT":
      return "Explicit confirmed-threat evidence is associated with this infrastructure.";
  }
}

export function classifyInfrastructureContext(
  input: ContextualClassificationInput
): ContextualClassification {
  const confirmedThreatLinks = input.relationships.filter(
    (relationship) =>
      relationship.confirmedThreat ||
      hasConfirmedThreatTag(relationship.relatedTags ?? [])
  ).length;

  const highRiskRelatedNodeIds = new Set(
    input.relationships.flatMap((relationship, index) =>
      (relationship.relatedRiskScore ?? 0) >= 65
        ? [relationship.relatedNodeId ?? `relationship:${index}`]
        : []
    )
  );

  const highRiskRelatedNodes = highRiskRelatedNodeIds.size;

  const highConfidenceRelationshipCount = input.relationships.filter(
    (relationship) =>
      Number.isFinite(relationship.confidence) &&
      relationship.confidence >= HIGH_CONFIDENCE_THRESHOLD
  ).length;

  const mlAvailable = input.mlAnalysis?.status === "AVAILABLE";
  const mlMaliciousProbability = mlAvailable
    ? input.mlAnalysis?.scores?.malicious
    : undefined;

  const modelIsValidated = [
    "validated",
    "production"
  ].includes((input.mlAnalysis?.modelStatus ?? "").toLowerCase());

  const validatedMaliciousSignal =
    modelIsValidated &&
    input.mlAnalysis?.prediction === 1 &&
    typeof mlMaliciousProbability === "number" &&
    mlMaliciousProbability >= Math.max(
      VALIDATED_ML_THRESHOLD,
      input.mlAnalysis.threshold ?? VALIDATED_ML_THRESHOLD
    );

  const context: ContextualClassification["context"] = {
    ruleRiskScore: input.riskScore,
    ruleRiskLevel: input.riskLevel,
    evidenceCount: input.evidenceCount,
    rootTagCount: input.rootTags.length,
    relationshipCount: input.relationships.length,
    highConfidenceRelationshipCount,
    confirmedThreatLinks,
    highRiskRelatedNodes,
    openAnomalyCount: input.openAnomalies.length,
    mlAvailable,
    ...(typeof mlMaliciousProbability === "number"
      ? { mlMaliciousProbability }
      : {})
  };

  const signals: ContextualSignal[] = [];

  if (input.findings.length > 0) {
    signals.push({
      code: "RULE_ENGINE_FINDINGS",
      source: "RULE_ENGINE",
      severity: input.riskScore >= 85
        ? "CRITICAL"
        : input.riskScore >= 65
          ? "HIGH"
          : input.riskScore >= 35
            ? "MEDIUM"
            : "LOW",
      title: "Risk engine findings",
      description: input.findings
        .map((finding) => finding.title)
        .join("; "),
      count: input.findings.length,
      value: input.riskScore
    });
  }

  if (
    hasConfirmedThreatTag(input.rootTags) ||
    confirmedThreatLinks > 0
  ) {
    signals.push({
      code: "CONFIRMED_THREAT_CONTEXT",
      source: "GRAPH",
      severity: "CRITICAL",
      title: "Confirmed threat relationship",
      description: "A confirmed-threat tag or relationship is explicitly present in the stored context.",
      count: confirmedThreatLinks
    });
  }

  if (highRiskRelatedNodes > 0) {
    signals.push({
      code: "HIGH_RISK_RELATED_NODES",
      source: "GRAPH",
      severity: "HIGH",
      title: "High-risk related infrastructure",
      description: "Related infrastructure nodes have a stored risk score of at least 65. Each related node is counted once.",
      count: highRiskRelatedNodes
    });
  }

  if (highConfidenceRelationshipCount > 0) {
    signals.push({
      code: "HIGH_CONFIDENCE_RELATIONSHIPS",
      source: "GRAPH",
      severity: "INFO",
      title: "High-confidence graph relationships",
      description: "The graph contains relationships with confidence of at least 0.8. This is contextual information, not proof of malicious activity.",
      count: highConfidenceRelationshipCount
    });
  }

  if (input.openAnomalies.length > 0) {
    const categories = [...new Set(
      input.openAnomalies.map((anomaly) => anomaly.category)
    )];

    signals.push({
      code: "OPEN_ANOMALIES",
      source: "ANOMALY",
      severity: "MEDIUM",
      title: "Open infrastructure anomalies",
      description: `Open anomalies were recorded in these categories: ${categories.join(", ")}.`,
      count: input.openAnomalies.length
    });
  }

  if (mlAvailable && typeof mlMaliciousProbability === "number") {
    signals.push({
      code: "ML_MALICIOUS_PROBABILITY",
      source: "ML",
      severity: validatedMaliciousSignal ? "MEDIUM" : "INFO",
      title: "ML malicious-class probability",
      description: validatedMaliciousSignal
        ? "A validated or production model returned a high malicious-class probability. This remains supporting evidence."
        : `The model returned a malicious-class probability of ${(mlMaliciousProbability * 100).toFixed(1)}%. Experimental or unvalidated model output does not determine the contextual class.`,
      value: Number(mlMaliciousProbability.toFixed(4))
    });
  }

  if (
    input.graphAnalysis?.status === "AVAILABLE" &&
    typeof input.graphAnalysis.scores?.malicious === "number"
  ) {
    const probability = input.graphAnalysis.scores.malicious;

    signals.push({
      code: "GRAPH_ML_MALICIOUS_PROBABILITY",
      source: "GRAPH",
      severity: "INFO",
      title: "Graph ML malicious-class probability",
      description: `The experimental graph model returned a malicious-class probability of ${(probability * 100).toFixed(1)}%. This is recorded as supporting information and does not independently change the contextual class.`,
      value: Number(probability.toFixed(4))
    });
  }

  const hasObservedData =
    context.evidenceCount > 0 ||
    context.rootTagCount > 0 ||
    context.relationshipCount > 0 ||
    context.openAnomalyCount > 0 ||
    (input.mlAnalysis?.features?.dns_record_count ?? 0) > 0 ||
    (input.mlAnalysis?.features?.nameserver_count ?? 0) > 0;

  if (hasObservedData && signals.length === 0) {
    signals.push({
      code: "OBSERVED_CONTEXT",
      source: "EVIDENCE",
      severity: "INFO",
      title: "Observed infrastructure context",
      description: "Evidence or infrastructure relationships are available, with no significant risk indicator identified by the current classifier."
    });
  }

  const classification = classify(
    input,
    context,
    validatedMaliciousSignal
  );

  return {
    classification,
    summary: buildSummary(classification),
    classifierVersion: CLASSIFIER_VERSION,
    context,
    signals,
    evaluatedAt: input.evaluatedAt ?? new Date()
  };
}
