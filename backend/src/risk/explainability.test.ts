import test from "node:test";
import assert from "node:assert/strict";

import { buildExplainabilityReport } from "./explainability.js";
import type {
  ContextualClassification,
  GraphMLAnalysis,
  MLAnalysis,
  RiskFinding
} from "./risk.types.js";

function context(
  overrides: Partial<ContextualClassification> = {}
): ContextualClassification {
  return {
    classification: "LOW_RISK",
    summary: "Observed context is available, but no significant risk indicators were identified.",
    classifierVersion: "1.0.0",
    context: {
      ruleRiskScore: 0,
      ruleRiskLevel: "LOW",
      evidenceCount: 2,
      rootTagCount: 0,
      relationshipCount: 0,
      highConfidenceRelationshipCount: 0,
      confirmedThreatLinks: 0,
      highRiskRelatedNodes: 0,
      openAnomalyCount: 0,
      mlAvailable: false
    },
    signals: [],
    evaluatedAt: new Date("2026-12-10T12:00:00.000Z"),
    ...overrides
  };
}

const unavailableMl: MLAnalysis = {
  status: "UNAVAILABLE",
  reason: "MODEL_UNAVAILABLE",
  evaluatedAt: new Date("2026-12-10T12:00:00.000Z")
};

const unavailableGraph: GraphMLAnalysis = {
  status: "UNAVAILABLE",
  reason: "GRAPH_MODEL_UNAVAILABLE",
  evaluatedAt: new Date("2026-12-10T12:00:00.000Z")
};

function baseInput(overrides: {
  reasons?: RiskFinding[];
  mlAnalysis?: MLAnalysis;
  graphAnalysis?: GraphMLAnalysis;
  contextualClassification?: ContextualClassification;
  riskScore?: number;
} = {}) {
  return {
    riskScore: overrides.riskScore ?? 0,
    confidence: overrides.reasons?.length ? 0.8 : 0,
    level: "LOW" as const,
    decision: "MONITOR" as const,
    reasons: overrides.reasons ?? [],
    mlAnalysis: overrides.mlAnalysis ?? unavailableMl,
    graphAnalysis: overrides.graphAnalysis ?? unavailableGraph,
    contextualClassification: overrides.contextualClassification ?? context(),
    evaluatedAt: new Date("2026-12-10T12:00:00.000Z")
  };
}

test("attributes rule points and evidence counts to their original finding", () => {
  const finding: RiskFinding = {
    code: "SUSPICIOUS_CERTIFICATE_REUSE",
    title: "Suspicious certificate reuse",
    description: "A certificate is shared across multiple unrelated domains.",
    points: 25,
    confidence: 0.85,
    evidenceIds: ["evidence-1", "evidence-2"]
  };

  const report = buildExplainabilityReport(
    baseInput({ reasons: [finding], riskScore: 25 })
  );

  assert.equal(report.riskScoreBreakdown.rawRulePoints, 25);
  assert.equal(report.riskScoreBreakdown.appliedRiskScore, 25);
  assert.equal(report.riskScoreBreakdown.cappedAt100, false);
  assert.equal(report.factors[0].code, finding.code);
  assert.equal(report.factors[0].scoreContribution, 25);
  assert.equal(report.factors[0].evidenceCount, 2);
});

test("explains the 100-point cap without changing raw rule attribution", () => {
  const report = buildExplainabilityReport(
    baseInput({
      reasons: [
        { code: "RULE_A", title: "A", description: "A", points: 80, confidence: 0.8, evidenceIds: [] },
        { code: "RULE_B", title: "B", description: "B", points: 40, confidence: 0.9, evidenceIds: [] }
      ],
      riskScore: 100
    })
  );

  assert.equal(report.riskScoreBreakdown.rawRulePoints, 120);
  assert.equal(report.riskScoreBreakdown.appliedRiskScore, 100);
  assert.equal(report.riskScoreBreakdown.cappedAt100, true);
});

test("does not present experimental infrastructure ML as a decision driver", () => {
  const report = buildExplainabilityReport(
    baseInput({
      mlAnalysis: {
        status: "AVAILABLE",
        modelVersion: "1.0.0",
        modelStatus: "experimental",
        prediction: 1,
        scores: { legitimate: 0.05, malicious: 0.95 },
        threshold: 0.5,
        evaluatedAt: new Date()
      }
    })
  );

  const model = report.models.find((item) => item.model === "INFRASTRUCTURE_ML");
  assert.equal(model?.influencedClassification, false);
  assert.match(model?.interpretation ?? "", /not marked as validated/i);
  assert.ok(report.limitations.some((item) => /not validated/i.test(item)));
});

test("identifies a validated ML signal as eligible contextual input", () => {
  const report = buildExplainabilityReport(
    baseInput({
      mlAnalysis: {
        status: "AVAILABLE",
        modelVersion: "2.0.0",
        modelStatus: "validated",
        prediction: 1,
        scores: { legitimate: 0.1, malicious: 0.9 },
        threshold: 0.8,
        evaluatedAt: new Date()
      },
      contextualClassification: context({
        classification: "SUSPICIOUS",
        signals: [{
          code: "ML_MALICIOUS_PROBABILITY",
          source: "ML",
          severity: "MEDIUM",
          title: "ML malicious-class probability",
          description: "Validated ML signal.",
          value: 0.9
        }]
      })
    })
  );

  const model = report.models.find((item) => item.model === "INFRASTRUCTURE_ML");
  assert.equal(model?.influencedClassification, true);
});

test("never treats experimental graph ML as a contextual decision driver", () => {
  const report = buildExplainabilityReport(
    baseInput({
      graphAnalysis: {
        status: "AVAILABLE",
        modelVersion: "graph-1.0.0",
        modelStatus: "experimental",
        prediction: 1,
        scores: { legitimate: 0.08, malicious: 0.92 },
        threshold: 0.5,
        evaluatedAt: new Date()
      }
    })
  );

  const model = report.models.find((item) => item.model === "GRAPH_ML");
  assert.equal(model?.influencedClassification, false);
  assert.ok(report.limitations.some((item) => /Graph ML output is experimental/i.test(item)));
});

test("reports model unavailability and preserves evidence coverage limitations", () => {
  const report = buildExplainabilityReport(
    baseInput({
      contextualClassification: context({
        context: {
          ...context().context,
          evidenceCount: 0
        }
      })
    })
  );

  assert.equal(report.models[0].status, "UNAVAILABLE");
  assert.ok(report.limitations.some((item) => /MODEL_UNAVAILABLE/.test(item)));
  assert.ok(report.limitations.some((item) => /No stored evidence/i.test(item)));
});

test("keeps model probabilities separate from numeric rule score", () => {
  const report = buildExplainabilityReport(
    baseInput({
      riskScore: 10,
      reasons: [{
        code: "RULE_A",
        title: "Rule A",
        description: "A rule finding.",
        points: 10,
        confidence: 0.8,
        evidenceIds: []
      }],
      mlAnalysis: {
        status: "AVAILABLE",
        modelVersion: "1.0.0",
        modelStatus: "experimental",
        prediction: 1,
        scores: { legitimate: 0.2, malicious: 0.8 },
        threshold: 0.5,
        evaluatedAt: new Date()
      }
    })
  );

  assert.equal(report.riskScoreBreakdown.appliedRiskScore, 10);
  assert.equal(report.models[0].maliciousProbability, 0.8);
  assert.match(report.methodology, /kept separate from the numeric rule score/i);
});
