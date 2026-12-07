import test from "node:test";
import assert from "node:assert/strict";

import { evaluateBlockingPolicy } from "./blocking.policy.js";

const eligibleAsset = {
  assetType: "IP",
  riskScore: 90,
  confidence: 0.85,
  level: "CRITICAL",
  decision: "BLOCK_CANDIDATE",
  allowlisted: false,
};

test("allows a critical asset with sufficient confidence", () => {
  const result = evaluateBlockingPolicy(eligibleAsset);

  assert.equal(result.allowed, true);
  assert.equal(result.code, "BLOCKING_ELIGIBLE");
});

test("rejects an allowlisted asset", () => {
  const result = evaluateBlockingPolicy({
    ...eligibleAsset,
    allowlisted: true,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "ASSET_ALLOWLISTED");
});

test("rejects insufficient risk score", () => {
  const result = evaluateBlockingPolicy({
    ...eligibleAsset,
    riskScore: 70,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "INSUFFICIENT_RISK_SCORE");
});

test("rejects insufficient confidence", () => {
  const result = evaluateBlockingPolicy({
    ...eligibleAsset,
    confidence: 0.5,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "INSUFFICIENT_CONFIDENCE");
});

test("rejects non-blockable asset types", () => {
  const result = evaluateBlockingPolicy({
    ...eligibleAsset,
    assetType: "ASN",
  });

  assert.equal(result.allowed, false);
  assert.equal(result.code, "UNSUPPORTED_ASSET_TYPE");
});
