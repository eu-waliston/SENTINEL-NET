# SentinelNet Graph ML

The graph model uses structural features extracted from a bounded two-hop ego graph. It is a graph-feature classifier (Random Forest), not a Graph Neural Network.

## Features

- `node_count`: unique nodes in the sampled ego graph, including the root.
- `edge_count`: unique relationship records in the sample.
- `root_degree`: unique direct neighbors of the root node.
- `mean_neighbor_degree` / `max_neighbor_degree`: degrees of direct neighbors within the sampled graph.
- `relationship_type_diversity`: distinct relationship types represented in the sample.
- `mean_edge_confidence`: mean confidence across sampled relationship records.
- `graph_density`: density of the undirected simple graph.
- `local_clustering_coefficient`: proportion of possible links that exist between the root's direct neighbors.
- `two_hop_reach`: unique nodes at distance exactly two from the root.

The backend caps sampling at 500 direct edges and 2,500 ego edges to keep analysis bounded. These are sampled graph metrics, not guaranteed global graph statistics.

The feature extractor deliberately excludes risk scores, labels and threat tags so that the graph model does not learn directly from the current rule-based target.

## Training data

Create `ml-service/data/graph_training.csv` from real, independently labeled infrastructure observations. Required columns:

- All feature columns listed in `src/ml/graph_features.py`.
- `label`: `0` for legitimate and `1` for malicious, backed by a trusted or analyst-reviewed source.
- `group_id`: a group identifier for the connected infrastructure cluster, campaign, or investigation family.

Do not use the current SentinelNet risk score or model output as the graph label. That would train the model to reproduce its own assumptions.

The trainer uses `GroupShuffleSplit` and requires at least ten independent groups and searches for a group-disjoint split that contains both labels in train and test. A group must not appear in both train and test sets. The test partition must contain both labels.

## Train

From the repository root:

```bash
cd ml-service
source ../.venv/bin/activate
python -m src.ml.graph_train
```

The command writes:

- `models/sentinelnet-graph-v1.joblib`
- `models/sentinelnet-graph-v1-metrics.json`

## Inference

The FastAPI endpoint is `POST /graph/predict`. It returns the prediction, legitimate and malicious probabilities, threshold, model version and status.

Until a real graph dataset is supplied and a model is trained, the endpoint returns HTTP 503. The backend still extracts and persists graph features while marking graph inference as unavailable.
