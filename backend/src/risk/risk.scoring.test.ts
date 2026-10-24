
import test from "node:test";
import assert from "node:assert/strict";

import { calculateRisk } from "./risk.scoring.js";
import type { RiskFinding } from "./risk.types.js";

function finding(
  code: string,
  points: number,
  confidence = 0.8
): RiskFinding {
  return {
    code,
    title: code,
    description: "Synthetic test finding",
    points,
    confidence,
    evidenceIds: []
  };
}

test("returns UNKNOWN when evidence is insufficient", () => {
  const result = calculateRisk([], false);

  assert.equal(result.riskScore, 0);
  assert.equal(result.confidence, 0);
  assert.equal(result.level, "UNKNOWN");
  assert.equal(result.decision, "INSUFFICIENT_DATA");
});

test("returns LOW when evidence exists without risk findings", () => {
  const result = calculateRisk([], true);

  assert.equal(result.riskScore, 0);
  assert.equal(result.level, "LOW");
  assert.equal(result.decision, "MONITOR");
});

test("calculates score and average confidence", () => {
  const result = calculateRisk(
    [
      finding("SIGNAL_A", 30, 0.8),
      finding("SIGNAL_B", 25, 0.6)
    ],
    true
  );

  assert.equal(result.riskScore, 55);
  assert.equal(result.confidence, 0.7);
  assert.equal(result.level, "MEDIUM");
  assert.equal(result.decision, "REVIEW");
});

test("caps the score at 100", () => {
  const result = calculateRisk(
    [
      finding("SIGNAL_A", 70),
      finding("SIGNAL_B", 60)
    ],
    true
  );

  assert.equal(result.riskScore, 100);
  assert.equal(result.level, "CRITICAL");
  assert.equal(result.decision, "BLOCK_CANDIDATE");
});

test("does not count the same rule code twice", () => {
  const result = calculateRisk(
    [
      finding("DUPLICATE", 35),
      finding("DUPLICATE", 35)
    ],
    true
  );

  assert.equal(result.riskScore, 35);
});
