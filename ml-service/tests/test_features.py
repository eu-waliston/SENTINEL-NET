
import pytest

from src.ml.features import validate_features


VALID_FEATURES = {
    "relationship_count": 4,
    "distinct_related_nodes": 3,
    "confirmed_threat_links": 1,
    "mean_relationship_confidence": 0.85,
    "dns_record_count": 5,
    "nameserver_count": 2,
    "certificate_reuse_count": 1,
    "observation_age_days": 30.0,
}


def test_valid_features_are_numeric():
    values = validate_features(VALID_FEATURES)

    assert len(values) == 8
    assert all(isinstance(value, float) for value in values)


def test_negative_count_is_rejected():
    features = {
        **VALID_FEATURES,
        "relationship_count": -1,
    }

    with pytest.raises(ValueError):
        validate_features(features)


def test_invalid_confidence_is_rejected():
    features = {
        **VALID_FEATURES,
        "mean_relationship_confidence": 1.5,
    }

    with pytest.raises(ValueError):
        validate_features(features)


def test_infinite_values_are_rejected():
    features = {
        **VALID_FEATURES,
        "observation_age_days": float("inf"),
    }

    with pytest.raises(ValueError):
        validate_features(features)
