import test from "node:test";
import assert from "node:assert/strict";

import { classifyInfrastructureContext } from "./contextual-classifier.js";
import type { ContextualClassificationInput } from "./contextual-classifier.js";

function baseInput(
  overrides: Partial<ContextualClassificationInput> = {}
): ContextualClassificationInput {
  return {
    riskScore: 0,
    riskLevel: "LOW",
    findings: [],
    rootTags: [],
    evidenceCount: 1,
    relationships: [],
    openAnomalies: [],
    ...overrides
  };
}

test("returns INSUFFICIENT_DATA when no context is observed", () => {
  const result = classifyInfrastructureContext(
    baseInput({ evidenceCount: 0 })
  );

  assert.equal(result.classification, "INSUFFICIENT_DATA");
  assert.match(result.summary, /not enough observed evidence/i);
});

test("returns LOW_RISK when evidence exists without significant indicators", () => {
  const result = classifyInfrastructureContext(
    baseInput({ evidenceCount: 3 })
  );

  assert.equal(result.classification, "LOW_RISK");
  assert.equal(result.context.evidenceCount, 3);
  assert.ok(result.signals.some((signal) => signal.code === "OBSERVED_CONTEXT"));
});

test("returns SUSPICIOUS when an open anomaly exists", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      openAnomalies: [{ category: "DNS_CHANGE", occurrences: 2 }]
    })
  );

  assert.equal(result.classification, "SUSPICIOUS");
  assert.ok(result.signals.some((signal) => signal.code === "OPEN_ANOMALIES"));
});

test("returns SUSPICIOUS when rule score reaches the contextual threshold", () => {
  const result = classifyInfrastructureContext(
    baseInput({ riskScore: 35 })
  );

  assert.equal(result.classification, "SUSPICIOUS");
});

test("returns HIGH_RISK for a strong rule-based risk score", () => {
  const result = classifyInfrastructureContext(
    baseInput({ riskScore: 65, riskLevel: "HIGH" })
  );

  assert.equal(result.classification, "HIGH_RISK");
  assert.equal(result.context.ruleRiskScore, 65);
});

test("returns CONFIRMED_THREAT for an explicit root threat tag", () => {
  const result = classifyInfrastructureContext(
    baseInput({ rootTags: ["confirmed-threat"] })
  );

  assert.equal(result.classification, "CONFIRMED_THREAT");
  assert.ok(result.signals.some((signal) => signal.code === "CONFIRMED_THREAT_CONTEXT"));
});

test("returns CONFIRMED_THREAT for an explicit confirmed graph relationship", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      relationships: [{
        relatedNodeId: "node-1",
        confidence: 0.94,
        confirmedThreat: true,
        relatedRiskScore: 20
      }]
    })
  );

  assert.equal(result.classification, "CONFIRMED_THREAT");
  assert.equal(result.context.confirmedThreatLinks, 1);
});

test("does not let an experimental ML model classify infrastructure as suspicious", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      mlAnalysis: {
        status: "AVAILABLE",
        prediction: 1,
        scores: { legitimate: 0.05, malicious: 0.95 },
        modelVersion: "1.0.0",
        threshold: 0.5,
        modelStatus: "experimental",
        evaluatedAt: new Date()
      }
    })
  );

  assert.equal(result.classification, "LOW_RISK");
  assert.ok(result.signals.some((signal) => signal.code === "ML_MALICIOUS_PROBABILITY"));
  assert.equal(
    result.signals.find((signal) => signal.code === "ML_MALICIOUS_PROBABILITY")?.severity,
    "INFO"
  );
});

test("uses a validated ML signal as supporting contextual evidence", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      mlAnalysis: {
        status: "AVAILABLE",
        prediction: 1,
        scores: { legitimate: 0.1, malicious: 0.9 },
        modelVersion: "2.0.0",
        threshold: 0.5,
        modelStatus: "validated",
        evaluatedAt: new Date()
      }
    })
  );

  assert.equal(result.classification, "SUSPICIOUS");
});

test("does not use a validated ML probability below its configured decision threshold", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      mlAnalysis: {
        status: "AVAILABLE",
        prediction: 0,
        scores: { legitimate: 0.15, malicious: 0.85 },
        modelVersion: "2.0.0",
        threshold: 0.9,
        modelStatus: "validated",
        evaluatedAt: new Date()
      }
    })
  );

  assert.equal(result.classification, "LOW_RISK");
});

test("records experimental graph ML output without changing contextual classification", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      graphAnalysis: {
        status: "AVAILABLE",
        prediction: 1,
        scores: { legitimate: 0.08, malicious: 0.92 },
        modelVersion: "graph-1.0.0",
        threshold: 0.5,
        modelStatus: "experimental",
        evaluatedAt: new Date()
      }
    })
  );

  assert.equal(result.classification, "LOW_RISK");
  const graphSignal = result.signals.find(
    (signal) => signal.code === "GRAPH_ML_MALICIOUS_PROBABILITY"
  );

  assert.ok(graphSignal);
  assert.equal(graphSignal?.severity, "INFO");
});

test("combines open anomalies and multiple unique high-risk graph neighbors", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      relationships: [
        { relatedNodeId: "node-a", confidence: 0.9, confirmedThreat: false, relatedRiskScore: 80 },
        { relatedNodeId: "node-a", confidence: 0.95, confirmedThreat: false, relatedRiskScore: 80 },
        { relatedNodeId: "node-b", confidence: 0.95, confirmedThreat: false, relatedRiskScore: 75 }
      ],
      openAnomalies: [{ category: "DNS_CHANGE", occurrences: 1 }]
    })
  );

  assert.equal(result.classification, "HIGH_RISK");
  assert.equal(result.context.highRiskRelatedNodes, 2);
  assert.equal(result.context.openAnomalyCount, 1);
});

test("high-confidence relationships alone do not prove suspicious behavior", () => {
  const result = classifyInfrastructureContext(
    baseInput({
      relationships: [
        { relatedNodeId: "node-a", confidence: 0.95, confirmedThreat: false, relatedRiskScore: 5 },
        { relatedNodeId: "node-b", confidence: 0.98, confirmedThreat: false, relatedRiskScore: 10 }
      ]
    })
  );

  assert.equal(result.classification, "LOW_RISK");
  assert.equal(result.context.highConfidenceRelationshipCount, 2);
});
