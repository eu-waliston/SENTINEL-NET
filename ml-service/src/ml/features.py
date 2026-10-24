
from typing import TypedDict


class InfrastructureFeatures(TypedDict):
    relationship_count: int
    distinct_related_nodes: int
    confirmed_threat_links: int
    mean_relationship_confidence: float
    dns_record_count: int
    nameserver_count: int
    certificate_reuse_count: int
    observation_age_days: float


FEATURE_NAMES = [
    "relationship_count",
    "distinct_related_nodes",
    "confirmed_threat_links",
    "mean_relationship_confidence",
    "dns_record_count",
    "nameserver_count",
    "certificate_reuse_count",
    "observation_age_days",
]


def validate_features(
    features: InfrastructureFeatures,
) -> list[float]:
    values = [features[name] for name in FEATURE_NAMES]

    for value in values:
        if not isinstance(value, (int, float)):
            raise ValueError("Features must be numeric")

        if not float("-inf") < float(value) < float("inf"):
            raise ValueError("Features must be finite")

    for name in (
        "relationship_count",
        "distinct_related_nodes",
        "confirmed_threat_links",
        "dns_record_count",
        "nameserver_count",
        "certificate_reuse_count",
        "observation_age_days",
    ):
        if features[name] < 0:
            raise ValueError(f"{name} cannot be negative")

    if not 0 <= features["mean_relationship_confidence"] <= 1:
        raise ValueError(
            "mean_relationship_confidence must be between 0 and 1"
        )

    return [float(value) for value in values]
