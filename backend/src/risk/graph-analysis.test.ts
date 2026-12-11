import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAvailableGraphAnalysis,
  buildUnavailableGraphAnalysis
} from "./graph-analysis.js";

import type { GraphFeatureSnapshot } from "./risk.types.js";

const features: GraphFeatureSnapshot = {
  node_count: 4,
  edge_count: 4,
  root_degree: 2,
  mean_neighbor_degree: 2,
  max_neighbor_degree: 3,
  relationship_type_diversity: 2,
  mean_edge_confidence: 0.85,
  graph_density: 0.66,
  local_clustering_coefficient: 0.5,
  two_hop_reach: 1
};

test("stores an available graph model prediction and feature snapshot", () => {
  const result = buildAvailableGraphAnalysis(
    features,
    {
      modelVersion: "graph-1.0.0",
      prediction: 1,
      scores: { legitimate: 0.1, malicious: 0.9 },
      threshold: 0.5,
      status: "experimental"
    }
  );

  assert.equal(result.status, "AVAILABLE");
  assert.equal(result.modelVersion, "graph-1.0.0");
  assert.equal(result.prediction, 1);
  assert.equal(result.scores?.malicious, 0.9);
  assert.deepEqual(result.features, features);
});

test("preserves graph features when the graph model is unavailable", () => {
  const result = buildUnavailableGraphAnalysis(
    "GRAPH_MODEL_UNAVAILABLE",
    "Graph ML model has not been trained",
    features
  );

  assert.equal(result.status, "UNAVAILABLE");
  assert.equal(result.reason, "GRAPH_MODEL_UNAVAILABLE");
  assert.equal(result.prediction, undefined);
  assert.deepEqual(result.features, features);
});
