from pathlib import Path
import json

import joblib
import pandas as pd

from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from src.ml.graph_features import GRAPH_FEATURE_NAMES


ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = ROOT / "data" / "graph_training.csv"
MODEL_DIR = ROOT / "models"
MODEL_PATH = MODEL_DIR / "sentinelnet-graph-v1.joblib"
METRICS_PATH = MODEL_DIR / "sentinelnet-graph-v1-metrics.json"
MODEL_VERSION = "graph-1.0.0"


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Graph training dataset not found: {DATA_PATH}"
        )

    df = pd.read_csv(DATA_PATH)
    required = set(GRAPH_FEATURE_NAMES + ["label"])
    missing = required - set(df.columns)

    if missing:
        raise ValueError(
            f"Missing required graph columns: {sorted(missing)}"
        )

    df = df[GRAPH_FEATURE_NAMES + ["label"]].copy()

    for column in GRAPH_FEATURE_NAMES + ["label"]:
        df[column] = pd.to_numeric(
            df[column], errors="coerce"
        )

    df = df.dropna(subset=["label"])

    if not df["label"].isin([0, 1]).all():
        raise ValueError("Labels must be 0 or 1.")

    df = df.dropna(subset=GRAPH_FEATURE_NAMES)

    if df["label"].nunique() != 2:
        raise ValueError(
            "Graph training data must contain both classes: 0 and 1."
        )

    if df["label"].value_counts().min() < 2:
        raise ValueError(
            "At least two graph samples per class are required."
        )

    X = df[GRAPH_FEATURE_NAMES]
    y = df["label"].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        (
            "classifier",
            RandomForestClassifier(
                n_estimators=400,
                class_weight="balanced",
                random_state=42,
                n_jobs=-1,
                min_samples_leaf=2,
            ),
        ),
    ])

    pipeline.fit(X_train, y_train)

    predictions = pipeline.predict(X_test)
    probabilities = pipeline.predict_proba(X_test)[:, 1]

    metrics = {
        "model_version": MODEL_VERSION,
        "feature_names": GRAPH_FEATURE_NAMES,
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "class_distribution": {
            str(k): int(v)
            for k, v in y.value_counts().items()
        },
        "classification_report": classification_report(
            y_test,
            predictions,
            output_dict=True,
            zero_division=0,
        ),
        "confusion_matrix": confusion_matrix(
            y_test,
            predictions,
            labels=[0, 1],
        ).tolist(),
        "roc_auc": (
            float(roc_auc_score(y_test, probabilities))
            if y_test.nunique() == 2
            else None
        ),
    }

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, MODEL_PATH)
    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2),
        encoding="utf-8",
    )

    print(f"Graph model saved to: {MODEL_PATH}")
    print(f"Graph metrics saved to: {METRICS_PATH}")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
