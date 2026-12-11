# M9.5 — Intelligent Prioritization

SentinelNet assigns an operational priority to every new risk assessment. Priority is a deterministic, explainable triage score, separate from the existing numeric Risk Score and contextual classification.

## What it uses

The priority engine reads only data already available in the assessment pipeline:

- Rule-based risk score and mean confidence of active rule findings.
- Contextual classification.
- Active alert severity, latest detection time and occurrence count.
- Open anomaly category, latest detection time and occurrence count when no alert has been synchronized.
- Confirmed threat links and high-risk related infrastructure nodes.

The engine does not infer business criticality because the current infrastructure model does not collect a reliable business-impact field. Graph relationships are used only as a structural spread proxy. Experimental ML probabilities are not consumed directly by the prioritization engine.

## Score model

| Component | Maximum |
| --- | ---: |
| Rule-based risk score | 35 |
| Contextual classification | 20 |
| Rule finding confidence | 10 |
| Highest active alert/anomaly severity | 15 |
| Signal recurrence | 10 |
| Signal freshness | 5 |
| Graph relationship impact | 5 |
| **Total** | **100** |

The recurrence component uses the highest occurrence count across active alerts and open anomalies, rather than adding both and counting the same event twice. Freshness uses the most recent active signal. Alert severity is compared with a conservative category-based severity for every open anomaly, so an unsynchronized anomaly is not ignored.

The confidence component uses the existing mean confidence of active rule findings. This value is not a calibrated probability.

## Priority bands

| Band | Meaning | Triage guidance |
| --- | --- | --- |
| `P0_IMMEDIATE` | Immediate | Confirmed threat, block candidate, or score at least 85. Validate evidence and escalate; no automatic blocking occurs. |
| `P1_URGENT` | Urgent | Score at least 60. Review ahead of the standard queue. |
| `P2_HIGH` | High | Score at least 40. Review during the current investigation cycle. |
| `P3_NORMAL` | Normal | Score at least 20. Standard analyst triage. |
| `P4_BACKLOG` | Backlog | Lower urgency or insufficient supporting signals. Continue monitoring and reassess. |

A confirmed threat or a `BLOCK_CANDIDATE` decision enters P0 regardless of the weighted score. A priority band is a recommendation for human triage, not an authorization to block infrastructure.

## API

A risk assessment now includes a `prioritization` object and persists it with the assessment.

Retrieve the latest assessment per infrastructure, sorted by priority score:

```http
GET /api/risk/priorities
```

Optional query parameters:

- `band`: one of `P0_IMMEDIATE`, `P1_URGENT`, `P2_HIGH`, `P3_NORMAL`, `P4_BACKLOG`.
- `limit`: integer from 1 to 100; defaults to 50.

Example:

```http
GET /api/risk/priorities?band=P0_IMMEDIATE&limit=20
```

The queue returns only the latest assessment for each infrastructure, including the priority factors and infrastructure type/value. Historical assessments remain stored. Existing assessments created before M9.5 do not have a priority snapshot; run a new risk analysis after deployment to add that infrastructure to the queue.

## Validation

From `backend/`:

```bash
npm run build
npm test
```
