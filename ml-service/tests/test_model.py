
# ml-service/tests/test_model.py

from src.ml.features import InfrastructureFeatures
from src.ml.model import predict


class FakeModel:
    """Modelo controlado para testar o contrato de inferência."""

    classes_ = [0, 1]

    def predict_proba(self, data):
        return [[0.8, 0.2]]


VALID_FEATURES: InfrastructureFeatures = {
    "relationship_count": 4,
    "distinct_related_nodes": 3,
    "confirmed_threat_links": 1,
    "mean_relationship_confidence": 0.85,
    "dns_record_count": 5,
    "nameserver_count": 2,
    "certificate_reuse_count": 1,
    "observation_age_days": 30.0,
}


def test_prediction_returns_expected_contract():
    result = predict(VALID_FEATURES, model=FakeModel())

    assert result["modelVersion"] == "1.0.0"
    assert result["prediction"] == 0
    assert result["scores"]["legitimate"] == 0.8
    assert result["scores"]["malicious"] == 0.2
    assert result["status"] == "experimental"


def test_prediction_uses_malicious_class_probability():
    class MaliciousFakeModel:
        classes_ = [0, 1]

        def predict_proba(self, data):
            return [[0.1, 0.9]]

    result = predict(VALID_FEATURES, model=MaliciousFakeModel())

    assert result["prediction"] == 1
    assert result["scores"]["malicious"] == 0.9
