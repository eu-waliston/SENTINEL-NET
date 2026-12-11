import pytest

from src.ml.graph_features import validate_graph_features


VALID_GRAPH_FEATURES = {
    "node_count": 4,
    "edge_count": 4,
    "root_degree": 2,
    "mean_neighbor_degree": 2.0,
    "max_neighbor_degree": 3,
    "relationship_type_diversity": 2,
    "mean_edge_confidence": 0.85,
    "graph_density": 0.66,
    "local_clustering_coefficient": 0.5,
    "two_hop_reach": 1,
}


def test_valid_graph_features_are_numeric():
    values = validate_graph_features(VALID_GRAPH_FEATURES)

    assert len(values) == 10
    assert all(isinstance(value, float) for value in values)


def test_negative_graph_count_is_rejected():
    features = {
        **VALID_GRAPH_FEATURES,
        "edge_count": -1,
    }

    with pytest.raises(ValueError):
        validate_graph_features(features)


def test_ratio_above_one_is_rejected():
    features = {
        **VALID_GRAPH_FEATURES,
        "graph_density": 1.2,
    }

    with pytest.raises(ValueError):
        validate_graph_features(features)


def test_root_degree_cannot_exceed_node_count():
    features = {
        **VALID_GRAPH_FEATURES,
        "node_count": 2,
        "root_degree": 2,
    }

    with pytest.raises(ValueError):
        validate_graph_features(features)


def test_boolean_is_not_accepted_as_integer_feature():
    features = {
        **VALID_GRAPH_FEATURES,
        "edge_count": True,
    }

    with pytest.raises(ValueError):
        validate_graph_features(features)
