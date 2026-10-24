
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from src.ml.features import InfrastructureFeatures
from src.ml.model import predict


class FeatureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relationship_count: int = Field(ge=0)
    distinct_related_nodes: int = Field(ge=0)
    confirmed_threat_links: int = Field(ge=0)
    mean_relationship_confidence: float = Field(ge=0, le=1)
    dns_record_count: int = Field(ge=0)
    nameserver_count: int = Field(ge=0)
    certificate_reuse_count: int = Field(ge=0)
    observation_age_days: float = Field(ge=0)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(
    title="SentinelNet ML Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "sentinelnet-ml"}


@app.post("/predict")
def predict_risk(request: FeatureRequest):
    try:
        features: InfrastructureFeatures = request.model_dump()
        return predict(features)
    except RuntimeError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error
