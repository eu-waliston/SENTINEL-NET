from fastapi.testclient import TestClient

from src.main import app

client = TestClient(app)


VALID_GRAPH_REQUEST = {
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


def test_graph_prediction_rejects_extra_fields():
    response = client.post(
        "/graph/predict",
        json={**VALID_GRAPH_REQUEST, "unexpected": True},
    )

    assert response.status_code == 422


def test_graph_prediction_rejects_invalid_density():
    response = client.post(
        "/graph/predict",
        json={**VALID_GRAPH_REQUEST, "graph_density": 1.5},
    )

    assert response.status_code == 422


def test_graph_prediction_rejects_zero_nodes():
    response = client.post(
        "/graph/predict",
        json={**VALID_GRAPH_REQUEST, "node_count": 0},
    )

    assert response.status_code == 422



def test_graph_prediction_returns_503_when_model_is_not_trained(monkeypatch):
    def unavailable_model(_features):
        raise RuntimeError("Graph ML model is not trained")

    monkeypatch.setattr("src.main.predict_graph", unavailable_model)

    response = client.post(
        "/graph/predict",
        json=VALID_GRAPH_REQUEST,
    )

    assert response.status_code == 503
    assert "Graph ML model is not trained" in response.json()["detail"]
