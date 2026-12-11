from src.ml.graph_features import GraphFeatures
from src.ml.graph_model import predict_graph


class FakeGraphModel:
    classes_ = [0, 1]

    def predict_proba(self, data):
        return [[0.15, 0.85]]


VALID_GRAPH_FEATURES: GraphFeatures = {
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


def test_graph_prediction_returns_expected_contract():
    result = predict_graph(VALID_GRAPH_FEATURES, model=FakeGraphModel())

    assert result["modelVersion"] == "graph-1.0.0"
    assert result["prediction"] == 1
    assert result["scores"]["malicious"] == 0.85
    assert result["scores"]["legitimate"] == 0.15
    assert result["status"] == "experimental"


def test_graph_model_rejects_missing_classes():
    class InvalidModel:
        classes_ = [0]

        def predict_proba(self, data):
            return [[1.0]]

    try:
        predict_graph(VALID_GRAPH_FEATURES, model=InvalidModel())
    except ValueError as error:
        assert "classes 0 and 1" in str(error)
    else:
        raise AssertionError("Expected graph model class validation to fail")
