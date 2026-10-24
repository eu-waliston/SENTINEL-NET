
from pathlib import Path

import joblib
import pandas as pd

from src.ml.features import (
    FEATURE_NAMES,
    InfrastructureFeatures,
    validate_features,
)


ROOT = Path(__file__).resolve().parents[2]
MODEL_PATH = ROOT / "models" / "sentinelnet-risk-v1.joblib"


def load_model():
    if not MODEL_PATH.exists():
        raise RuntimeError(
            "ML model is not trained. Run src/ml/train.py first."
        )

    # Só carregue artefatos joblib provenientes de uma fonte confiável.
    return joblib.load(MODEL_PATH)


def predict(
    features: InfrastructureFeatures,
    model=None,
) -> dict:
    values = validate_features(features)

    active_model = model if model is not None else load_model()

    frame = pd.DataFrame(
        [values],
        columns=FEATURE_NAMES,
    )

    probabilities = active_model.predict_proba(frame)[0]
    classes = list(active_model.classes_)

    positive_index = classes.index(1)
    negative_index = classes.index(0)

    return {
        "modelVersion": "1.0.0",
        "prediction": int(
            probabilities[positive_index] >= 0.5
        ),
        "scores": {
            "legitimate": float(probabilities[negative_index]),
            "malicious": float(probabilities[positive_index]),
        },
        "threshold": 0.5,
        "status": "experimental",
    }
