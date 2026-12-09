import test from "node:test";
import assert from "node:assert/strict";

import {
  buildListReconciliationPlan,
} from "./cloudflare-gateway.provider.js";

import type {
  BlockingIndicator,
} from "./blocking-provider.types.js";

test("detects indicators missing from Cloudflare", () => {
  const desired: BlockingIndicator[] = [
    {
      assetType: "DOMAIN",
      assetValue: "malicious.example",
      reason: "Threat intelligence confirmed.",
    },
  ];

  const plan = buildListReconciliationPlan([], desired);

  assert.equal(plan.desiredCount, 1);
  assert.equal(plan.observedCount, 0);

  assert.deepEqual(plan.missing, [
    "malicious.example",
  ]);

  assert.deepEqual(plan.staleManaged, []);
  assert.equal(plan.append.length, 1);
});

test("removes stale SentinelNet indicators only", () => {
  const existing = [
    {
      value: "old-threat.example",
      description: "SentinelNet: previous threat",
    },
    {
      value: "manual-entry.example",
      description: "Manually managed entry",
    },
    {
      value: "external-entry.example",
    },
  ];

  const desired: BlockingIndicator[] = [
    {
      assetType: "DOMAIN",
      assetValue: "current-threat.example",
      reason: "Confirmed threat.",
    },
  ];

  const plan = buildListReconciliationPlan(
    existing,
    desired,
  );

  assert.deepEqual(plan.remove, [
    "old-threat.example",
  ]);

  assert.deepEqual(plan.missing, [
    "current-threat.example",
  ]);

  assert.equal(plan.unmanagedPreserved, 2);
});

test("does not create duplicate indicators", () => {
  const desired: BlockingIndicator[] = [
    {
      assetType: "DOMAIN",
      assetValue: "Threat.Example",
      reason: "First detection.",
    },
    {
      assetType: "DOMAIN",
      assetValue: "threat.example",
      reason: "Second detection.",
    },
  ];

  const plan = buildListReconciliationPlan([], desired);

  assert.equal(plan.desiredCount, 1);
  assert.equal(plan.append.length, 1);
});

test("returns no drift when desired state matches managed items", () => {
  const existing = [
    {
      value: "threat.example",
      description: "SentinelNet: confirmed threat",
    },
  ];

  const desired: BlockingIndicator[] = [
    {
      assetType: "DOMAIN",
      assetValue: "threat.example",
      reason: "Confirmed threat.",
    },
  ];

  const plan = buildListReconciliationPlan(
    existing,
    desired,
  );

  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.staleManaged, []);
  assert.equal(plan.append.length, 0);
  assert.equal(plan.remove.length, 0);
});

