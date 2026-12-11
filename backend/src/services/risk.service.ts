import mongoose from "mongoose";

import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import { Anomaly } from "../models/anomaly.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";
import { Alert } from "../models/alert.model.js";

import { calculateRisk } from "../risk/risk.scoring.js";
import { buildAvailableMLAnalysis, buildUnavailableMLAnalysis } from "../risk/ml-analysis.js";
import { buildAvailableGraphAnalysis, buildUnavailableGraphAnalysis } from "../risk/graph-analysis.js";
import { classifyInfrastructureContext } from "../risk/contextual-classifier.js";
import { buildExplainabilityReport } from "../risk/explainability.js";
import { buildIntelligentPrioritization } from "../risk/priority-engine.js";
import { extractGraphFeatures } from "./graph-features.service.js";

import { riskRules } from "../risk/risk.rules.js";
import type {
  RiskContext,
  RiskLink,
  RiskNode
} from "../risk/risk.rules.js";

import type {
  RiskAssessmentResult,
  RiskFinding,
  MLFailureReason,
  GraphMLFailureReason
} from "../risk/risk.types.js";

import {
  extractInfrastructureFeatures
} from "./ml-features.service.js";

import {
  MLServiceError,
  GraphMLServiceError,
  predictInfrastructure,
  predictGraphStructure
} from "./ml.service.js";
import type { InfrastructureFeatures } from "./ml.service.js";

const RULES_VERSION = "1.0.0";

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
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
    relationship.source.toString() === infrastructure._id.toString()
      ? relationship.target
      : relationship.source
  );

  const [relatedNodes, openAnomalies, activeAlerts] = await Promise.all([
    Infrastructure.find({
      _id: { $in: relatedIds }
    }).lean(),
    Anomaly.find({
      infrastructureId: infrastructure._id,
      status: "OPEN"
    })
      .select("category occurrences lastDetectedAt")
      .lean(),
    Alert.find({
      infrastructureId: infrastructure._id,
      status: { $ne: "RESOLVED" }
    })
      .select("severity occurrences lastDetectedAt")
      .lean()
  ]);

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

  const links: RiskLink[] = relationships.flatMap((relationship) => {
    const relatedId =
      relationship.source.toString() === infrastructure._id.toString()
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
  });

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
  const hasEvidence =
    (infrastructure.evidence?.length ?? 0) > 0 ||
    reasons.length > 0;

  const assessment = calculateRisk(reasons, hasEvidence);

  let features: InfrastructureFeatures | undefined;
  let mlAnalysis: RiskAssessmentResult["mlAnalysis"];

  try {
    features = await extractInfrastructureFeatures(infrastructureId);
    const prediction = await predictInfrastructure(features);

    mlAnalysis = buildAvailableMLAnalysis(features, prediction);
  } catch (error) {
    const reason: MLFailureReason = error instanceof MLServiceError
      ? error.code
      : features
        ? "SERVICE_UNAVAILABLE"
        : "FEATURE_EXTRACTION_FAILED";

    const safeMessage = error instanceof MLServiceError
      ? error.message
      : features
        ? "ML service request failed"
        : "Unable to extract infrastructure features for ML analysis";

    mlAnalysis = buildUnavailableMLAnalysis(
      reason,
      safeMessage,
      features
    );

    console.warn(
      "[SentinelNet] ML analysis unavailable:",
      reason
    );
  }

  let graphFeatures: Awaited<ReturnType<typeof extractGraphFeatures>> | undefined;
  let graphAnalysis: RiskAssessmentResult["graphAnalysis"];

  try {
    graphFeatures = await extractGraphFeatures(infrastructureId);
    const graphPrediction = await predictGraphStructure(graphFeatures);

    graphAnalysis = buildAvailableGraphAnalysis(
      graphFeatures,
      graphPrediction
    );
  } catch (error) {
    const reason: GraphMLFailureReason = error instanceof GraphMLServiceError
      ? error.code
      : graphFeatures
        ? "GRAPH_SERVICE_UNAVAILABLE"
        : "GRAPH_FEATURE_EXTRACTION_FAILED";

    const safeMessage = error instanceof GraphMLServiceError
      ? error.message
      : graphFeatures
        ? "Graph ML service request failed"
        : "Unable to extract graph features";

    graphAnalysis = buildUnavailableGraphAnalysis(
      reason,
      safeMessage,
      graphFeatures
    );

    console.warn(
      "[SentinelNet] Graph ML analysis unavailable:",
      reason
    );
  }


  const evaluatedAt = new Date();

  const contextualClassification = classifyInfrastructureContext({
    riskScore: assessment.riskScore,
    riskLevel: assessment.level,
    findings: reasons,
    rootTags: asStringArray(infrastructure.tags),
    evidenceCount: infrastructure.evidence?.length ?? 0,
    relationships: relationships.map((relationship) => {
      const relatedId =
        relationship.source.toString() === infrastructure._id.toString()
          ? relationship.target.toString()
          : relationship.source.toString();

      const relatedNode = nodesById.get(relatedId);
      const metadata = relationship.metadata ?? {};

      return {
        relatedNodeId: relatedNode?._id.toString(),
        confidence: relationship.confidence,
        confirmedThreat: metadata.confirmedThreat === true,
        relatedRiskScore: relatedNode?.riskScore,
        relatedTags: asStringArray(relatedNode?.tags)
      };
    }),
    openAnomalies: openAnomalies.map((anomaly) => ({
      category: anomaly.category,
      occurrences: anomaly.occurrences
    })),
    mlAnalysis,
    graphAnalysis,
    evaluatedAt
  });

  const explainability = buildExplainabilityReport({
    riskScore: assessment.riskScore,
    confidence: assessment.confidence,
    level: assessment.level,
    decision: assessment.decision,
    reasons,
    mlAnalysis,
    graphAnalysis,
    contextualClassification,
    evaluatedAt
  });

  const prioritization = buildIntelligentPrioritization({
    riskScore: assessment.riskScore,
    confidence: assessment.confidence,
    decision: assessment.decision,
    contextualClassification,
    alerts: activeAlerts.map((alert) => ({
      severity: alert.severity,
      occurrences: alert.occurrences,
      lastDetectedAt: alert.lastDetectedAt
    })),
    anomalies: openAnomalies.map((anomaly) => ({
      category: anomaly.category,
      occurrences: anomaly.occurrences,
      lastDetectedAt: anomaly.lastDetectedAt
    })),
    evaluatedAt
  });

  const result: RiskAssessmentResult = {
    infrastructureId: infrastructure._id,
    ...assessment,
    reasons,
    evaluatedAt,
    rulesVersion: RULES_VERSION,
    mlAnalysis,
    graphAnalysis,
    contextualClassification,
    explainability,
    prioritization
  };

  await RiskAssessment.create(result);

  return result;
}
