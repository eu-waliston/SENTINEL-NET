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
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline

from src.ml.graph_features import GRAPH_FEATURE_NAMES


ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = ROOT / "data" / "graph_training.csv"
MODEL_DIR = ROOT / "models"
MODEL_PATH = MODEL_DIR / "sentinelnet-graph-v1.joblib"
METRICS_PATH = MODEL_DIR / "sentinelnet-graph-v1-metrics.json"
MODEL_VERSION = "graph-1.0.0"
GROUP_COLUMN = "group_id"


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Graph training dataset not found: {DATA_PATH}"
        )

    df = pd.read_csv(DATA_PATH)
    required = set(GRAPH_FEATURE_NAMES + ["label", GROUP_COLUMN])
    missing = required - set(df.columns)

    if missing:
        raise ValueError(
            f"Missing required graph columns: {sorted(missing)}"
        )

    df = df[GRAPH_FEATURE_NAMES + ["label", GROUP_COLUMN]].copy()

    for column in GRAPH_FEATURE_NAMES + ["label"]:
        df[column] = pd.to_numeric(
            df[column], errors="coerce"
        )

    df = df.dropna(subset=["label", GROUP_COLUMN] + GRAPH_FEATURE_NAMES)

    if not df["label"].isin([0, 1]).all():
        raise ValueError("Labels must be 0 or 1.")

    df["label"] = df["label"].astype(int)
    df[GROUP_COLUMN] = df[GROUP_COLUMN].astype(str).str.strip()

    if (df[GROUP_COLUMN] == "").any():
        raise ValueError("group_id cannot be empty.")

    if df["label"].nunique() != 2:
        raise ValueError(
            "Graph training data must contain both classes: 0 and 1."
        )

    if df["label"].value_counts().min() < 2:
        raise ValueError(
            "At least two samples per class are required."
        )

    if df[GROUP_COLUMN].nunique() < 10:
        raise ValueError(
            "At least ten independent group_id values are required "
            "to reserve enough groups for a grouped train/test split."
        )

    X = df[GRAPH_FEATURE_NAMES]
    y = df["label"]
    groups = df[GROUP_COLUMN]

    splitter = GroupShuffleSplit(
        n_splits=50,
        test_size=0.2,
        random_state=42,
    )

    selected_split = None

    for train_indices, test_indices in splitter.split(X, y, groups=groups):
        candidate_train_labels = y.iloc[train_indices]
        candidate_test_labels = y.iloc[test_indices]

        if (
            candidate_train_labels.nunique() == 2
            and candidate_test_labels.nunique() == 2
        ):
            selected_split = (train_indices, test_indices)
            break

    if selected_split is None:
        raise ValueError(
            "Could not create a group-disjoint split containing both labels "
            "in train and test. Add more independently labeled groups or "
            "review group assignment."
        )

    train_indices, test_indices = selected_split

    X_train = X.iloc[train_indices]
    X_test = X.iloc[test_indices]
    y_train = y.iloc[train_indices]
    y_test = y.iloc[test_indices]
    train_groups = groups.iloc[train_indices]
    test_groups = groups.iloc[test_indices]

    if set(train_groups).intersection(set(test_groups)):
        raise RuntimeError("Data leakage detected: group_id overlaps train and test.")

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
        "split_strategy": "GroupShuffleSplit",
        "group_column": GROUP_COLUMN,
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "train_groups": int(train_groups.nunique()),
        "test_groups": int(test_groups.nunique()),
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
        "roc_auc": float(roc_auc_score(y_test, probabilities)),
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
