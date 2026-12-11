import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAnalystAssistantBrief,
  type AnalystAssistantInput
} from "./analyst-assistant.js";

const now = new Date("2026-12-10T18:00:00.000Z");

function baseInput(overrides: Partial<AnalystAssistantInput> = {}): AnalystAssistantInput {
  return {
    infrastructure: {
      id: "asset-1",
      type: "DOMAIN",
      value: "example.test",
      riskScore: 0,
      tags: [],
      firstSeen: new Date("2026-12-01T00:00:00.000Z"),
      lastSeen: now,
      evidence: [{ source: "DNS_COLLECTOR", type: "DNS_RECORD", collectedAt: now }]
    },
    assessment: {
      riskScore: 10,
      confidence: 0.7,
      level: "LOW",
      decision: "MONITOR",
      reasons: [],
      evaluatedAt: now
    },
    alerts: [],
    anomalies: [],
    relationships: [],
    generatedAt: now,
    ...overrides
  };
}

test("identifies itself as a deterministic assistant and discloses no LLM was used", () => {
  const result = buildAnalystAssistantBrief(baseInput());
  assert.equal(result.assistant.mode, "RULE_BASED");
  assert.equal(result.assistant.generativeModelUsed, false);
  assert.equal(result.assessment.mlAnalysis, undefined);
  assert.equal(result.assessment.graphAnalysis, undefined);
  assert.match(result.limitations[0], /does not use a generative language model/i);
  assert.match(result.summary, /DOMAIN example.test/);
});

test("recommends immediate human validation for a block candidate without executing a block", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    assessment: {
      riskScore: 92,
      confidence: 0.9,
      level: "CRITICAL",
      decision: "BLOCK_CANDIDATE",
      reasons: [],
      evaluatedAt: now,
      contextualClassification: {
        classification: "HIGH_RISK",
        summary: "Strong rule-based indicators.",
        signals: []
      }
    }
  }));
  assert.equal(result.recommendations[0].priority, "IMMEDIATE");
  assert.match(result.recommendations[0].action, /does not execute blocks/i);
  assert.equal(result.investigationChecklist[0].completed, false);
});

test("excludes resolved alerts and orders active alerts by severity", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    alerts: [
      { title: "Low alert", description: "Low severity", severity: "LOW", status: "UNREAD", occurrences: 1, lastDetectedAt: now },
      { title: "Critical alert", description: "Critical severity", severity: "CRITICAL", status: "READ", occurrences: 2, lastDetectedAt: now },
      { title: "Resolved alert", description: "Already resolved", severity: "CRITICAL", status: "RESOLVED", occurrences: 4, lastDetectedAt: now }
    ]
  }));
  assert.equal(result.intelligenceSnapshot.activeAlertCount, 2);
  assert.equal(result.intelligenceSnapshot.alertSeverityCounts.CRITICAL, 1);
  assert.equal(result.alerts.length, 2);
  assert.equal(result.alerts[0].title, "Critical alert");
  assert.ok(result.recommendations.some((item) => item.id === "triage-severe-alerts"));
});

test("includes open anomaly change counts and recommends reviewing the changes", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    anomalies: [{
      category: "TEMPORAL_ACTIVITY_BURST",
      title: "Activity burst",
      description: "Unusual activity",
      status: "OPEN",
      occurrences: 3,
      lastDetectedAt: now,
      addedCount: 2,
      removedCount: 1
    }]
  }));
  assert.equal(result.intelligenceSnapshot.openAnomalyCount, 1);
  assert.equal(result.anomalies[0].addedCount, 2);
  assert.equal(result.anomalies[0].removedCount, 1);
  assert.ok(result.recommendations.some((item) => item.id === "review-open-anomalies"));
});

test("high-risk related infrastructure produces a graph investigation recommendation", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    relationships: [{
      type: "RESOLVES_TO",
      confidence: 0.92,
      direction: "OUTGOING",
      relatedInfrastructure: { id: "asset-2", type: "IP", value: "203.0.113.10", riskScore: 80, tags: ["suspicious"] }
    }]
  }));
  assert.equal(result.intelligenceSnapshot.highRiskRelatedNodeCount, 1);
  assert.ok(result.recommendations.some((item) => item.id === "investigate-high-risk-neighbors"));
});

test("does not interpret unavailable ML as benign and exposes the limitation", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    assessment: {
      riskScore: 10,
      confidence: 0.7,
      level: "LOW",
      decision: "MONITOR",
      reasons: [],
      evaluatedAt: now,
      mlAnalysis: { status: "UNAVAILABLE", reason: "MODEL_UNAVAILABLE", error: "Model not trained", evaluatedAt: now }
    }
  }));
  assert.ok(result.limitations.some((item) => /ML analysis was unavailable/i.test(item)));
  assert.ok(result.recommendations.some((item) => item.id === "account-for-model-availability"));
});

test("requests evidence collection when the infrastructure has no evidence records", () => {
  const result = buildAnalystAssistantBrief(baseInput({
    infrastructure: {
      id: "asset-1",
      type: "IP",
      value: "203.0.113.12",
      riskScore: 0,
      tags: [],
      firstSeen: now,
      lastSeen: now,
      evidence: []
    }
  }));
  assert.equal(result.intelligenceSnapshot.evidenceCount, 0);
  assert.ok(result.recommendations.some((item) => item.id === "collect-supporting-evidence"));
});

test("falls back to monitoring guidance when no urgent indicators exist", () => {
  const result = buildAnalystAssistantBrief(baseInput());
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].id, "continue-monitoring");
  assert.equal(result.recommendations[0].priority, "LOW");
});
