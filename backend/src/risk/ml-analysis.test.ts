import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAvailableMLAnalysis,
  buildUnavailableMLAnalysis
} from "./ml-analysis.js";

import type { MLFeatureSnapshot } from "./risk.types.js";

const features: MLFeatureSnapshot = {
  relationship_count: 4,
  distinct_related_nodes: 3,
  confirmed_threat_links: 1,
  mean_relationship_confidence: 0.85,
  dns_record_count: 5,
  nameserver_count: 2,
  certificate_reuse_count: 1,
  observation_age_days: 30
};

test("stores an available ML prediction with its feature snapshot", () => {
  const evaluatedAt = new Date("2026-12-10T12:00:00.000Z");

  const result = buildAvailableMLAnalysis(
    features,
    {
      modelVersion: "1.0.0",
      prediction: 1,
      scores: {
        legitimate: 0.12,
        malicious: 0.88
      },
      threshold: 0.5,
      status: "experimental"
    },
    evaluatedAt
  );

  assert.equal(result.status, "AVAILABLE");
  assert.equal(result.prediction, 1);
  assert.equal(result.scores?.malicious, 0.88);
  assert.equal(result.modelVersion, "1.0.0");
  assert.equal(result.modelStatus, "experimental");
  assert.deepEqual(result.features, features);
  assert.equal(result.evaluatedAt, evaluatedAt);
});

test("records model unavailability without fabricating a prediction", () => {
  const result = buildUnavailableMLAnalysis(
    "MODEL_UNAVAILABLE",
    "ML model is unavailable or has not been trained",
    features
  );

  assert.equal(result.status, "UNAVAILABLE");
  assert.equal(result.reason, "MODEL_UNAVAILABLE");
  assert.equal(result.prediction, undefined);
  assert.equal(result.scores, undefined);
  assert.deepEqual(result.features, features);
});

test("limits stored error details", () => {
  const result = buildUnavailableMLAnalysis(
    "SERVICE_UNAVAILABLE",
    "x".repeat(500)
  );

  assert.equal(result.error?.length, 300);
  assert.equal(result.status, "UNAVAILABLE");
});
