from pathlib import Path

import joblib
import pandas as pd

from src.ml.graph_features import (
    GRAPH_FEATURE_NAMES,
    GraphFeatures,
    validate_graph_features,
)


ROOT = Path(__file__).resolve().parents[2]
MODEL_PATH = ROOT / "models" / "sentinelnet-graph-v1.joblib"
GRAPH_MODEL_VERSION = "graph-1.0.0"
GRAPH_THRESHOLD = 0.5


def load_graph_model():
    if not MODEL_PATH.exists():
        raise RuntimeError(
            "Graph ML model is not trained. Run src/ml/graph_train.py first."
        )

    # Só carregue artefatos joblib provenientes de uma fonte confiável.
    return joblib.load(MODEL_PATH)


def predict_graph(
    features: GraphFeatures,
    model=None,
) -> dict:
    values = validate_graph_features(features)
    active_model = model if model is not None else load_graph_model()

    frame = pd.DataFrame(
        [values],
        columns=GRAPH_FEATURE_NAMES,
    )

    probabilities = active_model.predict_proba(frame)[0]
    classes = list(active_model.classes_)

    if 0 not in classes or 1 not in classes:
        raise ValueError("Graph model must expose classes 0 and 1")

    positive_index = classes.index(1)
    negative_index = classes.index(0)
    malicious_probability = float(probabilities[positive_index])

    return {
        "modelVersion": GRAPH_MODEL_VERSION,
        "prediction": int(malicious_probability >= GRAPH_THRESHOLD),
        "scores": {
            "legitimate": float(probabilities[negative_index]),
            "malicious": malicious_probability,
        },
        "threshold": GRAPH_THRESHOLD,
        "status": "experimental",
    }
