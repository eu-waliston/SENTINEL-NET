from typing import TypedDict

import math


class GraphFeatures(TypedDict):
    node_count: int
    edge_count: int
    root_degree: int
    mean_neighbor_degree: float
    max_neighbor_degree: int
    relationship_type_diversity: int
    mean_edge_confidence: float
    graph_density: float
    local_clustering_coefficient: float
    two_hop_reach: int


GRAPH_FEATURE_NAMES = [
    "node_count",
    "edge_count",
    "root_degree",
    "mean_neighbor_degree",
    "max_neighbor_degree",
    "relationship_type_diversity",
    "mean_edge_confidence",
    "graph_density",
    "local_clustering_coefficient",
    "two_hop_reach",
]

GRAPH_COUNT_FEATURES = [
    "node_count",
    "edge_count",
    "root_degree",
    "max_neighbor_degree",
    "relationship_type_diversity",
    "two_hop_reach",
]

GRAPH_RATIO_FEATURES = [
    "mean_edge_confidence",
    "graph_density",
    "local_clustering_coefficient",
]


def validate_graph_features(features: GraphFeatures) -> list[float]:
    values = [features[name] for name in GRAPH_FEATURE_NAMES]

    for value in values:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("Graph features must be numeric")

        if not math.isfinite(float(value)):
            raise ValueError("Graph features must be finite")

    for name in GRAPH_COUNT_FEATURES:
        value = features[name]
        if not isinstance(value, int) or isinstance(value, bool):
            raise ValueError(f"{name} must be an integer")
        if value < 0:
            raise ValueError(f"{name} cannot be negative")

    if features["node_count"] < 1:
        raise ValueError("node_count must be at least 1")

    if features["root_degree"] > features["node_count"] - 1:
        raise ValueError("root_degree cannot exceed node_count - 1")

    if features["max_neighbor_degree"] > features["node_count"] - 1:
        raise ValueError("max_neighbor_degree cannot exceed node_count - 1")

    if features["relationship_type_diversity"] > features["edge_count"]:
        raise ValueError("relationship_type_diversity cannot exceed edge_count")

    if features["two_hop_reach"] > features["node_count"] - 1:
        raise ValueError("two_hop_reach cannot exceed node_count - 1")

    for name in ("mean_neighbor_degree",):
        value = features[name]
        if value < 0 or value > features["node_count"] - 1:
            raise ValueError(f"{name} is outside the valid graph range")

    for name in GRAPH_RATIO_FEATURES:
        value = features[name]
        if not 0 <= value <= 1:
            raise ValueError(f"{name} must be between 0 and 1")

    return [float(value) for value in values]
