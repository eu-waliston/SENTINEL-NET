import type {
  GraphFeatureSnapshot,
  MLFeatureSnapshot
} from "../risk/risk.types.js";

const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL ?? "http://127.0.0.1:8000";

export type InfrastructureFeatures = MLFeatureSnapshot;

export type MLServiceErrorCode =
  | "MODEL_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "INVALID_REQUEST"
  | "INVALID_RESPONSE";

export class MLServiceError extends Error {
  constructor(
    public readonly code: MLServiceErrorCode,
    message: string
  ) {
    super(message);
    this.name = "MLServiceError";
  }
}

export type GraphMLServiceErrorCode =
  | "GRAPH_MODEL_UNAVAILABLE"
  | "GRAPH_SERVICE_UNAVAILABLE"
  | "INVALID_REQUEST"
  | "INVALID_RESPONSE";

export class GraphMLServiceError extends Error {
  constructor(
    public readonly code: GraphMLServiceErrorCode,
    message: string
  ) {
    super(message);
    this.name = "GraphMLServiceError";
  }
}

export interface MLPrediction {
  modelVersion: string;
  prediction: 0 | 1;
  scores: {
    legitimate: number;
    malicious: number;
  };
  threshold: number;
  status: string;
}

export type GraphMLPrediction = MLPrediction;

function validatePredictionPayload(result: unknown): MLPrediction {
  if (
    typeof result !== "object" ||
    result === null ||
    !("prediction" in result) ||
    !("scores" in result) ||
    !("modelVersion" in result) ||
    !("status" in result) ||
    !("threshold" in result)
  ) {
    throw new Error("ML service response does not match the expected contract");
  }

  const prediction = result.prediction;
  const scores = result.scores;

  if (
    (prediction !== 0 && prediction !== 1) ||
    typeof scores !== "object" ||
    scores === null ||
    !("legitimate" in scores) ||
    !("malicious" in scores) ||
    typeof scores.legitimate !== "number" ||
    typeof scores.malicious !== "number" ||
    !Number.isFinite(scores.legitimate) ||
    !Number.isFinite(scores.malicious) ||
    scores.legitimate < 0 ||
    scores.legitimate > 1 ||
    scores.malicious < 0 ||
    scores.malicious > 1 ||
    typeof result.modelVersion !== "string" ||
    typeof result.status !== "string" ||
    typeof result.threshold !== "number" ||
    !Number.isFinite(result.threshold) ||
    result.threshold < 0 ||
    result.threshold > 1
  ) {
    throw new Error("ML service returned an invalid prediction payload");
  }

  return result as MLPrediction;
}

export async function predictInfrastructure(
  features: InfrastructureFeatures
): Promise<MLPrediction> {
  let response: Response;

  try {
    response = await fetch(
      `${ML_SERVICE_URL}/predict`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(features),
        signal: AbortSignal.timeout(5000)
      }
    );
  } catch {
    throw new MLServiceError(
      "SERVICE_UNAVAILABLE",
      "ML service request failed"
    );
  }

  if (!response.ok) {
    if (response.status === 503) {
      throw new MLServiceError(
        "MODEL_UNAVAILABLE",
        "ML model is unavailable or has not been trained"
      );
    }

    if (response.status === 422) {
      throw new MLServiceError(
        "INVALID_REQUEST",
        "ML service rejected the feature payload"
      );
    }

    throw new MLServiceError(
      "SERVICE_UNAVAILABLE",
      `ML service returned HTTP ${response.status}`
    );
  }

  let result: unknown;

  try {
    result = await response.json();
  } catch {
    throw new MLServiceError(
      "INVALID_RESPONSE",
      "ML service returned invalid JSON"
    );
  }

  try {
    return validatePredictionPayload(result);
  } catch {
    throw new MLServiceError(
      "INVALID_RESPONSE",
      "ML service returned an invalid prediction payload"
    );
  }
}

export async function predictGraphStructure(
  features: GraphFeatureSnapshot
): Promise<GraphMLPrediction> {
  let response: Response;

  try {
    response = await fetch(
      `${ML_SERVICE_URL}/graph/predict`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(features),
        signal: AbortSignal.timeout(5000)
      }
    );
  } catch {
    throw new GraphMLServiceError(
      "GRAPH_SERVICE_UNAVAILABLE",
      "Graph ML service request failed"
    );
  }

  if (!response.ok) {
    if (response.status === 503) {
      throw new GraphMLServiceError(
        "GRAPH_MODEL_UNAVAILABLE",
        "Graph ML model is unavailable or has not been trained"
      );
    }

    if (response.status === 422) {
      throw new GraphMLServiceError(
        "INVALID_REQUEST",
        "Graph ML service rejected the feature payload"
      );
    }

    throw new GraphMLServiceError(
      "GRAPH_SERVICE_UNAVAILABLE",
      `Graph ML service returned HTTP ${response.status}`
    );
  }

  let result: unknown;

  try {
    result = await response.json();
  } catch {
    throw new GraphMLServiceError(
      "INVALID_RESPONSE",
      "Graph ML service returned invalid JSON"
    );
  }

  try {
    return validatePredictionPayload(result);
  } catch {
    throw new GraphMLServiceError(
      "INVALID_RESPONSE",
      "Graph ML service returned an invalid prediction payload"
    );
  }
}
