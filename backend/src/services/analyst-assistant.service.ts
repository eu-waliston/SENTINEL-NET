import { Types } from "mongoose";

import { Alert } from "../models/alert.model.js";
import { Anomaly } from "../models/anomaly.model.js";
import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";
import { buildAnalystAssistantBrief } from "../risk/analyst-assistant.js";

export async function createAnalystAssistantBrief(infrastructureId: string) {
  if (!Types.ObjectId.isValid(infrastructureId)) {
    throw new Error("Invalid infrastructure ID");
  }

  const infrastructure = await Infrastructure.findById(infrastructureId)
    .select("type value riskScore tags firstSeen lastSeen evidence")
    .lean();

  if (!infrastructure) return null;

  const assessment = await RiskAssessment.findOne({
    infrastructureId: infrastructure._id
  })
    .sort({ evaluatedAt: -1, _id: -1 })
    .lean();

  if (!assessment) return null;

  const [relationships, alerts, anomalies] = await Promise.all([
    Relationship.find({
      $or: [
        { source: infrastructure._id },
        { target: infrastructure._id }
      ]
    })
      .sort({ confidence: -1, lastSeen: -1 })
      .limit(100)
      .lean(),
    Alert.find({
      infrastructureId: infrastructure._id,
      status: { $ne: "RESOLVED" }
    })
      .sort({ lastDetectedAt: -1 })
      .limit(100)
      .lean(),
    Anomaly.find({
      infrastructureId: infrastructure._id,
      status: "OPEN"
    })
      .sort({ lastDetectedAt: -1 })
      .limit(100)
      .lean()
  ]);

  const relatedIds = [
    ...new Set(
      relationships.map((relationship) =>
        relationship.source.toString() === infrastructure._id.toString()
          ? relationship.target.toString()
          : relationship.source.toString()
      )
    )
  ];

  const relatedNodes = await Infrastructure.find({
    _id: { $in: relatedIds }
  })
    .select("type value riskScore tags")
    .lean();

  const relatedById = new Map(
    relatedNodes.map((node) => [node._id.toString(), node])
  );

  const relationshipContext = relationships.flatMap((relationship) => {
    const outgoing =
      relationship.source.toString() === infrastructure._id.toString();
    const relatedId = outgoing
      ? relationship.target.toString()
      : relationship.source.toString();
    const related = relatedById.get(relatedId);

    if (!related) return [];

    return [{
      type: relationship.type,
      confidence: relationship.confidence,
      direction: outgoing ? "OUTGOING" as const : "INCOMING" as const,
      relatedInfrastructure: {
        id: related._id.toString(),
        type: related.type,
        value: related.value,
        riskScore: related.riskScore,
        tags: related.tags ?? []
      }
    }];
  });

  return buildAnalystAssistantBrief({
    infrastructure: {
      id: infrastructure._id.toString(),
      type: infrastructure.type,
      value: infrastructure.value,
      riskScore: infrastructure.riskScore,
      tags: infrastructure.tags ?? [],
      firstSeen: infrastructure.firstSeen,
      lastSeen: infrastructure.lastSeen,
      evidence: (infrastructure.evidence ?? []).map((evidence) => ({
        source: evidence.source,
        type: evidence.type,
        collectedAt: evidence.collectedAt
      }))
    },
    assessment: {
      riskScore: assessment.riskScore,
      confidence: assessment.confidence,
      level: assessment.level,
      decision: assessment.decision,
      reasons: assessment.reasons ?? [],
      evaluatedAt: assessment.evaluatedAt,
      contextualClassification: assessment.contextualClassification,
      explainability: assessment.explainability,
      prioritization: assessment.prioritization,
      mlAnalysis: assessment.mlAnalysis,
      graphAnalysis: assessment.graphAnalysis
    },
    alerts: alerts.map((alert) => ({
      title: alert.title,
      description: alert.description,
      severity: alert.severity,
      status: alert.status,
      occurrences: alert.occurrences,
      lastDetectedAt: alert.lastDetectedAt
    })),
    anomalies: anomalies.map((anomaly) => ({
      category: anomaly.category,
      title: anomaly.title,
      description: anomaly.description,
      status: anomaly.status,
      occurrences: anomaly.occurrences,
      lastDetectedAt: anomaly.lastDetectedAt,
      addedCount: anomaly.changes?.added?.length ?? 0,
      removedCount: anomaly.changes?.removed?.length ?? 0
    })),
    relationships: relationshipContext
  });
}
