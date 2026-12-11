# M9.6 — Analyst Assistant

The Analyst Assistant creates a structured investigation brief from the latest stored risk assessment and current SentinelNet records.

## Current implementation mode

M9.6 is implemented as a deterministic, evidence-grounded assistant. It does not call an external generative AI or LLM provider. The response explicitly identifies `mode: RULE_BASED` and `generativeModelUsed: false`. This avoids implying that natural-language generation or an external model is configured when it is not.

## API

```http
GET /api/risk/:id/assistant
```

The `:id` parameter is the infrastructure MongoDB ObjectId. The endpoint returns HTTP 400 for an invalid ID and HTTP 404 when the infrastructure or a stored risk assessment cannot be found. Run a risk analysis first:

```http
POST /api/risk/analyze/:id
```

## Brief contents

- Infrastructure identity, tags and observation timestamps.
- Latest risk score, level, decision and rule findings.
- Contextual classification and signals.
- Explainability report and operational priority, when stored.
- Evidence count, sources, types and latest collection time.
- Active alerts, severity counts and open anomalies.
- Direct graph relationships and related high-risk infrastructure.
- Ordered analyst recommendations and an investigation checklist.
- Explicit limitations and model-availability caveats.

The response caps active alerts and anomalies at 20 each and direct relationships at 30. The data query is bounded to 100 alerts, anomalies and direct relationships per request. Raw evidence payloads are not copied into the brief; only source, type and collection time are included.

## Recommendation guardrails

- A block candidate or confirmed threat produces a human-validation and escalation recommendation. No blocking action is performed.
- Unavailable ML is never interpreted as a benign result.
- Relationship confidence is not treated as proof of malicious behavior.
- The assistant reports the stored risk confidence as-is and explicitly says it is not a calibrated probability.
- Recommendations are based only on fields available in the stored assessment and current infrastructure records.

## Validation

From `backend/`:

```bash
npm run build
npm test
```
