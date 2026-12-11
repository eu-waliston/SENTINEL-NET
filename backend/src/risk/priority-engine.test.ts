import test from "node:test";
import assert from "node:assert/strict";

import { buildIntelligentPrioritization } from "./priority-engine.js";
import type { ContextualClassification } from "./risk.types.js";
import type {
  PriorityAlertInput,
  PriorityAnomalyInput
} from "./priority-engine.js";

function classification(
  label: ContextualClassification["classification"] = "INSUFFICIENT_DATA",
  overrides: Partial<ContextualClassification["context"]> = {}
): ContextualClassification {
  return {
    classification: label,
    summary: "Test contextual assessment.",
    classifierVersion: "1.0.0",
    context: {
      ruleRiskScore: 0,
      ruleRiskLevel: "UNKNOWN",
      evidenceCount: 0,
      rootTagCount: 0,
      relationshipCount: 0,
      highConfidenceRelationshipCount: 0,
      confirmedThreatLinks: 0,
      highRiskRelatedNodes: 0,
      openAnomalyCount: 0,
      mlAvailable: false,
      ...overrides
    },
    signals: [],
    evaluatedAt: new Date("2026-12-10T12:00:00.000Z")
  };
}

const evaluatedAt = new Date("2026-12-10T12:00:00.000Z");

function build(overrides: {
  riskScore?: number;
  confidence?: number;
  decision?: "INSUFFICIENT_DATA" | "MONITOR" | "REVIEW" | "BLOCK_CANDIDATE";
  contextualClassification?: ContextualClassification;
  alerts?: PriorityAlertInput[];
  anomalies?: PriorityAnomalyInput[];
} = {}) {
  return buildIntelligentPrioritization({
    riskScore: overrides.riskScore ?? 0,
    confidence: overrides.confidence ?? 0,
    decision: overrides.decision ?? "INSUFFICIENT_DATA",
    contextualClassification: overrides.contextualClassification ?? classification(),
    alerts: overrides.alerts ?? [],
    anomalies: overrides.anomalies ?? [],
    evaluatedAt
  });
}

test("places an assessment without urgency indicators in P4 backlog", () => {
  const result = build();

  assert.equal(result.score, 0);
  assert.equal(result.band, "P4_BACKLOG");
  assert.equal(result.factors.length, 7);
  assert.match(result.recommendedAction, /monitoring/i);
});

test("explicit confirmed threat always receives immediate priority", () => {
  const result = build({
    riskScore: 5,
    contextualClassification: classification("CONFIRMED_THREAT", {
      confirmedThreatLinks: 1,
      relationshipCount: 1
    })
  });

  assert.equal(result.band, "P0_IMMEDIATE");
  assert.equal(result.factors.find((item) => item.code === "CONTEXTUAL_CLASSIFICATION")?.points, 20);
  assert.match(result.recommendedAction, /Blocking is not automatic/i);
});

test("block candidate receives P0 without turning prioritization into automatic blocking", () => {
  const result = build({
    riskScore: 85,
    decision: "BLOCK_CANDIDATE",
    contextualClassification: classification("HIGH_RISK")
  });

  assert.equal(result.band, "P0_IMMEDIATE");
  assert.match(result.recommendedAction, /not automatic/i);
});

test("combines risk, context, confidence, severity, recurrence, freshness and graph impact", () => {
  const result = build({
    riskScore: 80,
    confidence: 0.8,
    decision: "REVIEW",
    contextualClassification: classification("SUSPICIOUS", {
      relationshipCount: 2,
      highRiskRelatedNodes: 1
    }),
    alerts: [{
      severity: "HIGH",
      occurrences: 5,
      lastDetectedAt: new Date(evaluatedAt.getTime() - 30 * 60_000)
    }]
  });

  assert.equal(result.score, 71);
  assert.equal(result.band, "P1_URGENT");
  assert.equal(result.factors.find((item) => item.code === "RISK_SCORE")?.points, 28);
  assert.equal(result.factors.find((item) => item.code === "ALERT_SEVERITY")?.points, 12);
  assert.equal(result.factors.find((item) => item.code === "SIGNAL_FRESHNESS")?.points, 5);
  assert.equal(result.factors.find((item) => item.code === "GRAPH_IMPACT")?.points, 3);
});

test("uses the highest severity and maximum occurrence count without double counting", () => {
  const result = build({
    alerts: [
      { severity: "LOW", occurrences: 2, lastDetectedAt: evaluatedAt },
      { severity: "CRITICAL", occurrences: 3, lastDetectedAt: evaluatedAt }
    ],
    anomalies: [
      { category: "TEMPORAL_ACTIVITY_BURST", occurrences: 9, lastDetectedAt: evaluatedAt }
    ]
  });

  assert.equal(result.context.highestSignalSeverity, "CRITICAL");
  assert.equal(result.context.maxOccurrences, 9);
  assert.equal(result.factors.find((item) => item.code === "ALERT_SEVERITY")?.points, 15);
  assert.equal(result.factors.find((item) => item.code === "SIGNAL_RECURRENCE")?.points, 9);
});

test("uses anomaly category severity when no active alert has been synchronized", () => {
  const result = build({
    anomalies: [{
      category: "TEMPORAL_ACTIVITY_BURST",
      occurrences: 2,
      lastDetectedAt: evaluatedAt
    }]
  });

  assert.equal(result.context.highestSignalSeverity, "HIGH");
  assert.equal(result.factors.find((item) => item.code === "ALERT_SEVERITY")?.points, 12);
});

test("compares anomaly severity with alert severity when both exist", () => {
  const result = build({
    alerts: [{
      severity: "LOW",
      occurrences: 1,
      lastDetectedAt: evaluatedAt
    }],
    anomalies: [{
      category: "TEMPORAL_ACTIVITY_BURST",
      occurrences: 2,
      lastDetectedAt: evaluatedAt
    }]
  });

  assert.equal(result.context.highestSignalSeverity, "HIGH");
  assert.equal(result.factors.find((item) => item.code === "ALERT_SEVERITY")?.points, 12);
});

test("reduces freshness contribution for older signals", () => {
  const result = build({
    alerts: [{
      severity: "MEDIUM",
      occurrences: 1,
      lastDetectedAt: new Date(evaluatedAt.getTime() - 4 * 24 * 60 * 60_000)
    }]
  });

  assert.equal(result.factors.find((item) => item.code === "SIGNAL_FRESHNESS")?.points, 1);
});

test("clamps invalid numeric values and never exceeds 100", () => {
  const result = build({
    riskScore: Number.NaN,
    confidence: Number.POSITIVE_INFINITY,
    decision: "BLOCK_CANDIDATE",
    contextualClassification: classification("CONFIRMED_THREAT", {
      confirmedThreatLinks: 1
    }),
    alerts: [{
      severity: "CRITICAL",
      occurrences: 10_000,
      lastDetectedAt: evaluatedAt
    }]
  });

  assert.equal(result.factors.find((item) => item.code === "RISK_SCORE")?.points, 0);
  assert.equal(result.factors.find((item) => item.code === "FINDING_CONFIDENCE")?.points, 0);
  assert.ok(result.score <= 100);
  assert.equal(result.band, "P0_IMMEDIATE");
});

test("keeps experimental graph output outside the prioritization input contract", () => {
  const result = build({
    contextualClassification: classification("LOW_RISK", {
      relationshipCount: 0
    })
  });

  assert.equal(result.factors.find((item) => item.code === "CONTEXTUAL_CLASSIFICATION")?.points, 3);
  assert.equal(result.factors.find((item) => item.code === "GRAPH_IMPACT")?.points, 0);
});
