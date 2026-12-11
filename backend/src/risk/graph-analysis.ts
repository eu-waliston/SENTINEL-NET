import type {
  GraphFeatureSnapshot,
  GraphMLAnalysis,
  GraphMLFailureReason
} from "./risk.types.js";

import type {
  GraphMLPrediction
} from "../services/ml.service.js";

export function buildAvailableGraphAnalysis(
  features: GraphFeatureSnapshot,
  prediction: GraphMLPrediction,
  evaluatedAt = new Date()
): GraphMLAnalysis {
  return {
    status: "AVAILABLE",
    modelVersion: prediction.modelVersion,
    prediction: prediction.prediction,
    scores: {
      legitimate: prediction.scores.legitimate,
      malicious: prediction.scores.malicious
    },
    threshold: prediction.threshold,
    modelStatus: prediction.status,
    features,
    evaluatedAt
  };
}

export function buildUnavailableGraphAnalysis(
  reason: GraphMLFailureReason,
  error: string,
  features?: GraphFeatureSnapshot,
  evaluatedAt = new Date()
): GraphMLAnalysis {
  return {
    status: "UNAVAILABLE",
    reason,
    ...(features ? { features } : {}),
    error: error.slice(0, 300),
    evaluatedAt
  };
}
