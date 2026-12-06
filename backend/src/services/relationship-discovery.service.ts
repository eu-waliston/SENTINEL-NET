import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import { recordInfrastructureChange } from "./infrastructure-change.service.js";

import type { RelationshipType } from "../models/relationship.model.js";

interface DiscoverRelationshipInput {
  sourceId: string;
  targetId: string;
  type: RelationshipType;
  confidence: number;
  observedAt?: Date;
  metadata?: Record<string, unknown>;
}
export async function discoverRelationship({
  sourceId,
  targetId,
  type,
  confidence,
  observedAt = new Date(),
  metadata = {},
}: DiscoverRelationshipInput) {
  if (sourceId === targetId) {
    throw new Error("Self relationships are not allowed");
  }

  if (confidence < 0 || confidence > 1) {
    throw new Error("Confidence must be between 0 and 1");
  }

  const [source, target] = await Promise.all([
    Infrastructure.findById(sourceId),
    Infrastructure.findById(targetId),
  ]);

  if (!source || !target) {
    throw new Error("Infrastructure node not found");
  }

  const existing = await Relationship.findOne({
    source: sourceId,
    target: targetId,
    type,
  });

  const relationship = await Relationship.findOneAndUpdate(
    {
      source: sourceId,
      target: targetId,
      type,
    },
    {
      $set: {
        lastSeen: observedAt,
        confidence,
        metadata,
      },
      $setOnInsert: {
        firstSeen: observedAt,
      },
    },
    {
      upsert: true,
      returnDocument: "after",
    },
  );

  if (!existing) {
    await recordInfrastructureChange({
      infrastructureId: sourceId,
      category: "RELATIONSHIP_ADDED",
      title: "New infrastructure relationship",
      description: `${source.type}:${source.value} is now related to ${target.type}:${target.value} through ${type}`,
      added: [
        {
          type,
          value: `${source.value} -> ${target.value}`,
        },
      ],
      observedAt,
    });
  }

  return {
    relationship,
    created: !existing,
  };
}
