import { createHash } from "node:crypto";

import { InfrastructureObservation } from "../models/infrastructure-observation.model.js";
import { BehaviorBaseline } from "../models/behavior-baseline.model.js";
import { Anomaly } from "../models/anomaly.model.js";

import type { DNSObservation } from "../types/intelligence.types.js";



interface BaselineInput {
  infrastructureId: string;
  observation: DNSObservation;
}

function normalizeRecords(records: DNSObservation["records"]) {
  return records
    .map((record) => ({
      type: record.type.toUpperCase(),
      value: record.value.trim().toLowerCase(),
    }))
    .sort((a, b) =>
      `${a.type}:${a.value}`.localeCompare(`${b.type}:${b.value}`),
    );
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function updateBehaviorBaseline({
  infrastructureId,
  observation,
}: BaselineInput) {
  const records = normalizeRecords(observation.records);
  const currentFingerprint = fingerprint(records);

  await InfrastructureObservation.create({
    infrastructureId,
    source: observation.source,
    observedAt: observation.collectedAt,
    records: observation.records,
  });

  const baseline = await BehaviorBaseline.findOne({
    infrastructureId,
  });

  if (!baseline) {
    const created = await BehaviorBaseline.create({
      infrastructureId,
      recordFingerprint: currentFingerprint,
      records,
      observationCount: 1,
      firstObservedAt: observation.collectedAt,
      lastObservedAt: observation.collectedAt,
    });

    return {
      status: "BASELINE_CREATED",
      changed: false,
      baseline: created,
    };
  }

  const baselineRecords = baseline.records.map((record) => ({
    type: record.type,
    value: record.value,
  }));

  const previousFingerprint = baseline.recordFingerprint;

  if (previousFingerprint === currentFingerprint) {
    baseline.observationCount += 1;
    baseline.lastObservedAt = observation.collectedAt;

    await baseline.save();

    return {
      status: "BASELINE_UNCHANGED",
      changed: false,
      baseline,
    };
  }

  const previousSet = new Set(
    baselineRecords.map((record) => `${record.type}:${record.value}`),
  );

  const currentSet = new Set(
    records.map((record) => `${record.type}:${record.value}`),
  );

  const added = records.filter(
    (record) => !previousSet.has(`${record.type}:${record.value}`),
  );

  const removed = baselineRecords.filter(
    (record) => !currentSet.has(`${record.type}:${record.value}`),
  );

  const anomalyFingerprint = fingerprint({
    infrastructureId,
    previousFingerprint,
    currentFingerprint,
  });

  const changes = { added, removed };

  await Anomaly.findOneAndUpdate(
    {
      infrastructureId,
      fingerprint: anomalyFingerprint,
    },
    {
      $setOnInsert: {
        category: "DNS_CHANGE",
        title: "DNS records changed",
        description:
          "DNS observation differs from the established behavior baseline.",
        fingerprint: anomalyFingerprint,
        changes,
        status: "OPEN",
        firstDetectedAt: observation.collectedAt,
      },
      $set: {
        lastDetectedAt: observation.collectedAt,
      },
      $inc: {
        occurrences: 1,
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: true,
    },
  );

  return {
    status: "DNS_CHANGE_DETECTED",
    changed: true,
    changes,
    baseline,
  };
}
