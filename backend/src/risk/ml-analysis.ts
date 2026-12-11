import type {
  MLAnalysis,
  MLFailureReason,
  MLFeatureSnapshot
} from "./risk.types.js";

import type {
  MLPrediction
} from "../services/ml.service.js";

export function buildAvailableMLAnalysis(
  features: MLFeatureSnapshot,
  prediction: MLPrediction,
  evaluatedAt = new Date()
): MLAnalysis {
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

export function buildUnavailableMLAnalysis(
  reason: MLFailureReason,
  error: string,
  features?: MLFeatureSnapshot,
  evaluatedAt = new Date()
): MLAnalysis {
  return {
    status: "UNAVAILABLE",
    reason,
    ...(features ? { features } : {}),
    error: error.slice(0, 300),
    evaluatedAt
  };
}
