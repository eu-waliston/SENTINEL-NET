
import mongoose, { Types } from "mongoose";

import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";

import { calculateRisk } from "../risk/risk.scoring.js";

import { riskRules } from "../risk/risk.rules.js";
import type {
  RiskContext,
  RiskLink,
  RiskNode
} from "../risk/risk.rules.js";

import type {
  RiskAssessmentResult,
  RiskDecision,
  RiskFinding,
  RiskLevel
} from "../risk/risk.types.js";

import {
  extractInfrastructureFeatures
} from "./ml-features.service.js";

import {
  predictInfrastructure
} from "./ml.service.js";

const RULES_VERSION = "1.0.0";



function classifyRisk(
  score: number,
  hasEvidence: boolean
): RiskLevel {
  if (!hasEvidence) return "UNKNOWN";
  if (score >= 85) return "CRITICAL";
  if (score >= 65) return "HIGH";
  if (score >= 35) return "MEDIUM";
  return "LOW";
}

function determineDecision(
  score: number,
  hasEvidence: boolean
): RiskDecision {
  if (!hasEvidence) return "INSUFFICIENT_DATA";
  if (score >= 85) return "BLOCK_CANDIDATE";
  if (score >= 50) return "REVIEW";
  return "MONITOR";
}

export async function assessInfrastructureRisk(
  infrastructureId: string
): Promise<RiskAssessmentResult> {
  if (!mongoose.isValidObjectId(infrastructureId)) {
    throw new Error("Invalid infrastructure ID");
  }

  const infrastructure = await Infrastructure.findById(
    infrastructureId
  ).lean();

  if (!infrastructure) {
    throw new Error("Infrastructure not found");
  }

  const relationships = await Relationship.find({
    $or: [
      { source: infrastructure._id },
      { target: infrastructure._id }
    ]
  }).lean();

  const relatedIds = relationships.map((relationship) =>
    relationship.source.toString() ===
      infrastructure._id.toString()
      ? relationship.target
      : relationship.source
  );

  const relatedNodes = await Infrastructure.find({
    _id: { $in: relatedIds }
  }).lean();

  const nodesById = new Map(
    relatedNodes.map((node) => [node._id.toString(), node])
  );

  const rootNode: RiskNode = {
    id: infrastructure._id.toString(),
    type: infrastructure.type,
    value: infrastructure.value,
    riskScore: infrastructure.riskScore,
    tags: infrastructure.tags ?? []
  };

  const links: RiskLink[] = relationships.flatMap(
    (relationship) => {
      const relatedId =
        relationship.source.toString() ===
          infrastructure._id.toString()
          ? relationship.target.toString()
          : relationship.source.toString();

      const node = nodesById.get(relatedId);

      if (!node) return [];

      return [{
        type: relationship.type,
        confidence: relationship.confidence,
        relatedNode: {
          id: node._id.toString(),
          type: node.type,
          value: node.value,
          riskScore: node.riskScore,
          tags: node.tags ?? []
        }
      }];
    }
  );

  const context: RiskContext = {
    infrastructure: rootNode,
    relationships: links
  };

  const findingsByCode = new Map<string, RiskFinding>();

  for (const rule of riskRules) {
    const finding = rule.evaluate(context);

    if (finding) {
      findingsByCode.set(finding.code, finding);
    }
  }

  const reasons = [...findingsByCode.values()];
  const riskScore = Math.min(
    100,
    reasons.reduce((sum, reason) => sum + reason.points, 0)
  );

  const hasEvidence =
    (infrastructure.evidence?.length ?? 0) > 0 ||
    reasons.length > 0;

  const assessment = calculateRisk(reasons, hasEvidence);

  const result: RiskAssessmentResult = {
    InfrastructureId: infrastructure._id,
    ...assessment,
    reasons,
    evaluatedAt: new Date(),
    rulesVersion: RULES_VERSION
  };

  await RiskAssessment.create(result);


  const features = await extractInfrastructureFeatures(infrastructureId);

  let mlPrediction = null;
  let mlError: string | null = null;

  try {
    mlPrediction = await predictInfrastructure(features);
  } catch (error) {
    mlError = error instanceof Error
      ? error.message
      : "Unknown ML service error";

    console.error("[SentinelNet] ML prediction unavailable:", mlError);
  }

  return result;
}
