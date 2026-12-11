# M9.4 — AI Explainability

SentinelNet exposes a deterministic explanation report for each persisted risk assessment. The report is generated from the exact assessment snapshot and stored beside the score, rule findings, model outputs and contextual classification.

## What the report explains

- The numeric score as the sum of unique rule findings, including the raw total and the applied 100-point cap.
- Each rule finding, its original description, point contribution, confidence and number of linked evidence identifiers.
- Contextual signals from graph relationships, anomalies, stored evidence and ML output.
- Infrastructure ML and graph ML availability, model version/status, prediction, malicious-class probability and whether the output was eligible to influence contextual classification.
- Data coverage and known limitations.

## Interpretation contract

- Rule findings are the only inputs to the numeric risk score.
- Contextual signals enrich the contextual classification but are not added to the numeric score.
- Infrastructure ML can be an eligible contextual signal only when the model status is `validated` or `production`, the prediction is malicious, and the probability meets the classifier threshold.
- Graph ML remains supporting information and does not independently change the contextual classification.
- Experimental or unavailable models are never described as confirmed evidence.
- Model probability is not a causal explanation. The current ML service does not emit per-instance SHAP values or feature-level attribution, and the report states this limitation explicitly.
- The report explains a historical snapshot; a later collection or assessment may produce different results.

## API

A new assessment is created with:

```http
POST /api/risk/analyze/:infrastructureId
```

Retrieve the latest persisted explanation with:

```http
GET /api/risk/:infrastructureId/explanation
```

The GET endpoint returns the latest assessment metadata and its `explainability` object. Run the analysis endpoint first when no explanation has been stored.

## Validation

From `backend/`:

```bash
npm run build
npm test
```
