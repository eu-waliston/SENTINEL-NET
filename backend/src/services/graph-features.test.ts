import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateGraphFeatures
} from "./graph-features.service.js";

test("returns zeroed structural metrics for an isolated node", () => {
  const result = calculateGraphFeatures("root", []);

  assert.deepEqual(result, {
    node_count: 1,
    edge_count: 0,
    root_degree: 0,
    mean_neighbor_degree: 0,
    max_neighbor_degree: 0,
    relationship_type_diversity: 0,
    mean_edge_confidence: 0,
    graph_density: 0,
    local_clustering_coefficient: 0,
    two_hop_reach: 0
  });
});

test("extracts degree and two-hop reach from a chain", () => {
  const result = calculateGraphFeatures("root", [
    {
      id: "e1",
      source: "root",
      target: "node-a",
      type: "RESOLVES_TO",
      confidence: 0.9
    },
    {
      id: "e2",
      source: "node-a",
      target: "node-b",
      type: "BELONGS_TO_ASN",
      confidence: 0.7
    }
  ]);

  assert.equal(result.node_count, 3);
  assert.equal(result.edge_count, 2);
  assert.equal(result.root_degree, 1);
  assert.equal(result.mean_neighbor_degree, 2);
  assert.equal(result.max_neighbor_degree, 2);
  assert.equal(result.relationship_type_diversity, 2);
  assert.equal(result.two_hop_reach, 1);
});

test("calculates local clustering for a fully connected root neighborhood", () => {
  const result = calculateGraphFeatures("root", [
    { id: "e1", source: "root", target: "a", type: "RESOLVES_TO", confidence: 1 },
    { id: "e2", source: "root", target: "b", type: "RESOLVES_TO", confidence: 1 },
    { id: "e3", source: "a", target: "b", type: "SHARES_INFRASTRUCTURE", confidence: 0.8 }
  ]);

  assert.equal(result.root_degree, 2);
  assert.equal(result.local_clustering_coefficient, 1);
  assert.equal(result.graph_density, 1);
  assert.equal(result.two_hop_reach, 0);
});

test("deduplicates repeated edge IDs and ignores invalid edges", () => {
  const result = calculateGraphFeatures("root", [
    { id: "same", source: "root", target: "a", type: "RESOLVES_TO", confidence: 0.9 },
    { id: "same", source: "root", target: "a", type: "RESOLVES_TO", confidence: 0.9 },
    { id: "invalid", source: "root", target: "b", type: "BAD", confidence: 1.4 }
  ]);

  assert.equal(result.edge_count, 1);
  assert.equal(result.node_count, 2);
  assert.equal(result.root_degree, 1);
});

test("keeps graph metrics within valid ranges", () => {
  const result = calculateGraphFeatures("root", [
    { id: "e1", source: "root", target: "a", type: "RESOLVES_TO", confidence: 0.2 },
    { id: "e2", source: "root", target: "b", type: "USES_CERTIFICATE", confidence: 0.8 },
    { id: "e3", source: "a", target: "b", type: "SHARES_INFRASTRUCTURE", confidence: 1 }
  ]);

  assert.ok(result.graph_density >= 0 && result.graph_density <= 1);
  assert.ok(result.local_clustering_coefficient >= 0 && result.local_clustering_coefficient <= 1);
  assert.ok(result.mean_edge_confidence >= 0 && result.mean_edge_confidence <= 1);
});
