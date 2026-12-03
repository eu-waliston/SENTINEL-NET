import { createHash } from "node:crypto";
import { Anomaly } from "../models/anomaly.model.js";

interface InfrastructureChangeInput {
  infrastructureId: string;
  category: string;
  title: string;
  description: string;
  added?: { type: string; value: string }[];
  removed?: { type: string; value: string }[];
  observedAt: Date;
}

export async function recordInfrastructureChange({
  infrastructureId,
  category,
  title,
  description,
  added = [],
  removed = [],
  observedAt,
}: InfrastructureChangeInput) {
  if (added.length === 0 && removed.length === 0) {
    return null;
  }

  const changes = {
    added,
    removed,
  };

  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        infrastructureId,
        category,
        changes,
      }),
    )
    .digest("hex");

  return Anomaly.findOneAndUpdate(
    {
      infrastructureId,
      fingerprint,
    },
    {
      $setOnInsert: {
        category,
        title,
        description,
        fingerprint,
        changes,
        status: "OPEN",
        firstDetectedAt: observedAt,
        occurrences: 0,
      },
      $set: {
        lastDetectedAt: observedAt,
      },
      $inc: {
        occurrences: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );
}
