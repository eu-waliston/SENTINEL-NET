import test from "node:test";
import assert from "node:assert/strict";

import {
  isRetryableCloudflareStatus,
  parseRetryAfterMs,
  calculateCloudflareRetryDelayMs,
} from "./cloudflare-gateway.provider.js";

import {
  calculateOperationRetryDelayMs,
} from "../../services/blocking-provider-operation.service.js";

test("recognizes temporary Cloudflare HTTP failures", () => {
  assert.equal(isRetryableCloudflareStatus(429), true);
  assert.equal(isRetryableCloudflareStatus(503), true);
  assert.equal(isRetryableCloudflareStatus(522), true);
});

test("does not retry permanent client errors", () => {
  assert.equal(isRetryableCloudflareStatus(400), false);
  assert.equal(isRetryableCloudflareStatus(401), false);
  assert.equal(isRetryableCloudflareStatus(403), false);
  assert.equal(isRetryableCloudflareStatus(404), false);
});

test("parses Retry-After seconds", () => {
  assert.equal(
    parseRetryAfterMs("5", 1000),
    5000,
  );
});

test("parses Retry-After HTTP date", () => {
  assert.equal(
    parseRetryAfterMs(
      new Date(6000).toUTCString(),
      1000,
    ),
    5000,
  );
});

test("uses exponential delay for provider retries", () => {
  assert.equal(
    calculateCloudflareRetryDelayMs(1),
    500,
  );

  assert.equal(
    calculateCloudflareRetryDelayMs(2),
    1000,
  );

  assert.equal(
    calculateCloudflareRetryDelayMs(3),
    2000,
  );
});

test("never retries before Retry-After expires", () => {
  assert.equal(
    calculateCloudflareRetryDelayMs(1, 8000),
    8000,
  );
});

test("provider operation backoff increases between attempts", () => {
  assert.equal(
    calculateOperationRetryDelayMs(1),
    5000,
  );

  assert.equal(
    calculateOperationRetryDelayMs(2),
    10000,
  );

  assert.equal(
    calculateOperationRetryDelayMs(3),
    20000,
  );
});

test("operation backoff respects Cloudflare Retry-After", () => {
  assert.equal(
    calculateOperationRetryDelayMs(1, 120_000),
    120_000,
  );
});

test("operation backoff has a five-minute maximum", () => {
  assert.equal(
    calculateOperationRetryDelayMs(20),
    300_000,
  );
});