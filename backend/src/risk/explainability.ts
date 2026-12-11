import type {
  ContextualClassification,
  ContextualSignal,
  GraphMLAnalysis,
  MLAnalysis,
  RiskDecision,
  RiskFinding,
  RiskLevel,
  ExplainabilityFactor,
  ExplainabilityModelOutput,
  ExplainabilityReport
} from "./risk.types.js";

export interface ExplainabilityInput {
  riskScore: number;
  confidence: number;
  level: RiskLevel;
  decision: RiskDecision;
  reasons: RiskFinding[];
  mlAnalysis: MLAnalysis;
  graphAnalysis: GraphMLAnalysis;
  contextualClassification: ContextualClassification;
  evaluatedAt?: Date;
}

function isValidatedMlSignal(
  signals: ContextualSignal[]
): boolean {
  return signals.some(
    (signal) =>
      signal.code === "ML_MALICIOUS_PROBABILITY" &&
      signal.severity !== "INFO"
  );
}

function describeModelOutput(
  name: ExplainabilityModelOutput["model"],
  analysis: MLAnalysis | GraphMLAnalysis,
  influencedClassification: boolean
): ExplainabilityModelOutput {
  if (analysis.status === "UNAVAILABLE") {
    const featureSnapshotAvailable = Boolean(analysis.features);
    return {
      model: name,
      status: "UNAVAILABLE",
      ...(analysis.reason ? { reason: analysis.reason } : {}),
      influencedClassification: false,
      interpretation: featureSnapshotAvailable
        ? "Features were extracted, but model inference was unavailable. No prediction was used."
        : "Model inference and its feature snapshot were unavailable. No prediction was used."
    };
  }

  const probability = analysis.scores?.malicious;
  const probabilityText = typeof probability === "number"
    ? ` The malicious-class probability was ${(probability * 100).toFixed(1)}%.`
    : "";

  const validationText = ["validated", "production"].includes(
    (analysis.modelStatus ?? "").toLowerCase()
  )
    ? " The model is marked as validated or production."
    : " The model is not marked as validated or production; its output is supporting information only.";

  const influenceText = influencedClassification
    ? " This validated ML signal was eligible to contribute to the contextual classification."
    : " This model output did not independently determine the contextual classification.";

  return {
    model: name,
    status: "AVAILABLE",
    ...(analysis.modelVersion ? { modelVersion: analysis.modelVersion } : {}),
    ...(analysis.modelStatus ? { modelStatus: analysis.modelStatus } : {}),
    ...(typeof analysis.prediction === "number"
      ? { prediction: analysis.prediction }
      : {}),
    ...(typeof probability === "number"
      ? { maliciousProbability: Number(probability.toFixed(4)) }
      : {}),
    ...(typeof analysis.threshold === "number"
      ? { threshold: analysis.threshold }
      : {}),
    influencedClassification,
    interpretation:
      `The model predicted ${analysis.prediction === 1 ? "the malicious class" : "the legitimate class"}.${probabilityText}${validationText}${influenceText}`
  };
}

function factorFromFinding(finding: RiskFinding): ExplainabilityFactor {
  return {
    code: finding.code,
    category: "RULE_FINDING",
    source: "RULE_ENGINE",
    impact: "INCREASES_RISK",
    title: finding.title,
    explanation: finding.description,
    scoreContribution: finding.points,
    confidence: finding.confidence,
    evidenceCount: finding.evidenceIds.length
  };
}

function factorFromSignal(signal: ContextualSignal): ExplainabilityFactor {
  const impact: ExplainabilityFactor["impact"] =
    signal.code === "CONFIRMED_THREAT_CONTEXT" ||
    signal.code === "HIGH_RISK_RELATED_NODES"
      ? "INCREASES_RISK"
      : signal.severity === "INFO"
        ? "NEUTRAL"
        : "SUPPORTS_REVIEW";

  return {
    code: signal.code,
    category: "CONTEXT_SIGNAL",
    source: signal.source,
    impact,
    title: signal.title,
    explanation: signal.description,
    ...(typeof signal.count === "number"
      ? { evidenceCount: signal.count }
      : {})
  };
}

function factorPriority(impact: ExplainabilityFactor["impact"]): number {
  switch (impact) {
    case "INCREASES_RISK":
      return 0;
    case "SUPPORTS_REVIEW":
      return 1;
    case "NEUTRAL":
      return 2;
    case "LIMITATION":
      return 3;
  }
}

export function buildExplainabilityReport(
  input: ExplainabilityInput
): ExplainabilityReport {
  const rawRulePoints = input.reasons.reduce(
    (total, finding) => total + finding.points,
    0
  );
  const validatedMlInfluence = isValidatedMlSignal(
    input.contextualClassification.signals
  );

  const models = [
    describeModelOutput(
      "INFRASTRUCTURE_ML",
      input.mlAnalysis,
      validatedMlInfluence
    ),
    describeModelOutput(
      "GRAPH_ML",
      input.graphAnalysis,
      false
    )
  ];

  const factors: ExplainabilityFactor[] = [
    ...input.reasons.map(factorFromFinding),
    ...input.contextualClassification.signals
      .filter((signal) => signal.code !== "RULE_ENGINE_FINDINGS")
      .map(factorFromSignal)
  ];

  if (input.contextualClassification.context.evidenceCount > 0) {
    factors.push({
      code: "EVIDENCE_COVERAGE",
      category: "DATA_COVERAGE",
      source: "EVIDENCE",
      impact: "NEUTRAL",
      title: "Stored evidence coverage",
      explanation: `${input.contextualClassification.context.evidenceCount} evidence item(s) were present in the infrastructure snapshot used for this assessment.`,
      evidenceCount: input.contextualClassification.context.evidenceCount
    });
  }

  factors.sort((left, right) =>
    factorPriority(left.impact) - factorPriority(right.impact) ||
    (right.scoreContribution ?? 0) - (left.scoreContribution ?? 0)
  );

  const limitations = [
    "This report explains the stored assessment snapshot. New observations can change a later assessment.",
    "Model probabilities describe model output; they are not causal explanations or proof of malicious activity.",
    "Per-instance SHAP or feature-level attribution is not currently produced by the ML services."
  ];

  if (input.reasons.length === 0) {
    limitations.push(
      "No rule finding contributed points to the numeric risk score."
    );
  }

  if (input.contextualClassification.context.evidenceCount === 0) {
    limitations.push(
      "No stored evidence items were attached to the infrastructure at assessment time."
    );
  }

  if (input.mlAnalysis.status === "UNAVAILABLE") {
    limitations.push(
      `Infrastructure ML inference was unavailable (${input.mlAnalysis.reason ?? "UNKNOWN"}).`
    );
  } else if (!["validated", "production"].includes(
    (input.mlAnalysis.modelStatus ?? "").toLowerCase()
  )) {
    limitations.push(
      "Infrastructure ML output is not validated or production-grade and is not used as a standalone risk decision."
    );
  }

  if (input.graphAnalysis.status === "UNAVAILABLE") {
    limitations.push(
      `Graph ML inference was unavailable (${input.graphAnalysis.reason ?? "UNKNOWN"}).`
    );
  } else if (!["validated", "production"].includes(
    (input.graphAnalysis.modelStatus ?? "").toLowerCase()
  )) {
    limitations.push(
      "Graph ML output is experimental supporting information and does not independently change the contextual classification."
    );
  } else {
    limitations.push(
      "Graph ML output is available but is not currently connected as an independent contextual classification driver."
    );
  }

  return {
    schemaVersion: "1.0.0",
    summary: input.contextualClassification.summary,
    assessment: {
      confidence: input.confidence,
      level: input.level,
      decision: input.decision,
      contextualClassification: input.contextualClassification.classification
    },
    methodology:
      "The numeric risk score is the capped sum of unique rule findings. Confidence is the mean confidence of those findings, not a calibrated probability. Contextual classification combines rule results with stored evidence, graph relationships, open anomalies and eligible validated ML signals. ML probabilities are kept separate from the numeric rule score.",
    riskScoreBreakdown: {
      rawRulePoints,
      appliedRiskScore: input.riskScore,
      cappedAt100: rawRulePoints > input.riskScore && input.riskScore === 100
    },
    factors: factors.slice(0, 50),
    models,
    limitations,
    evaluatedAt: input.evaluatedAt ?? new Date()
  };
}
