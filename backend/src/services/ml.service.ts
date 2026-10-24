
const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL ?? "http://127.0.0.1:8000";

export interface InfrastructureFeatures {
  relationship_count: number;
  distinct_related_nodes: number;
  confirmed_threat_links: number;
  mean_relationship_confidence: number;
  dns_record_count: number;
  nameserver_count: number;
  certificate_reuse_count: number;
  observation_age_days: number;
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

export async function predictInfrastructure(
  features: InfrastructureFeatures
): Promise<MLPrediction> {
  const response = await fetch(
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

  if (!response.ok) {
    throw new Error(
      `ML service returned HTTP ${response.status}`
    );
  }

  const result: unknown = await response.json();

  if (
    typeof result !== "object" ||
    result === null ||
    !("prediction" in result) ||
    !("scores" in result) ||
    !("modelVersion" in result) ||
    !("status" in result) ||
    !("threshold" in result)
  ) {
    throw new Error("Invalid response from ML service");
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
    typeof result.threshold !== "number"
  ) {
    throw new Error("Invalid prediction payload");
  }

  return result as MLPrediction;
}
