
from fastapi.testclient import TestClient

from src.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_prediction_rejects_extra_fields():
    response = client.post(
        "/predict",
        json={
            "relationship_count": 1,
            "unexpected_field": True,
        },
    )

    assert response.status_code == 422


def test_prediction_rejects_invalid_confidence():
    response = client.post(
        "/predict",
        json={
            "relationship_count": 1,
            "distinct_related_nodes": 1,
            "confirmed_threat_links": 0,
            "mean_relationship_confidence": 1.5,
            "dns_record_count": 2,
            "nameserver_count": 1,
            "certificate_reuse_count": 0,
            "observation_age_days": 5,
        },
    )

    assert response.status_code == 422
