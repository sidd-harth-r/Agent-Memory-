from fastapi import APIRouter

from app.api.deps import DB, CurrentUser
from app.config import settings
from app.engine.engine_settings import get_thresholds, get_weights, set_thresholds, set_weights
from app.schemas.api import SettingsOut, SettingsUpdate, Weights

router = APIRouter(prefix="/settings", tags=["settings"])


def _out(db) -> SettingsOut:
    return SettingsOut(weights=Weights(**get_weights(db)), thresholds=get_thresholds(db), embedding_model=settings.embedding_model,
                       embedding_dimensions=settings.embedding_dimensions, candidate_pool=settings.retrieval_candidate_pool)


@router.get("", response_model=SettingsOut)
def read_settings(user: CurrentUser, db: DB):
    return _out(db)


@router.patch("", response_model=SettingsOut)
def update_settings(body: SettingsUpdate, user: CurrentUser, db: DB):
    if body.weights is not None:
        set_weights(db, body.weights.model_dump(), user.id)
    if body.thresholds is not None:
        set_thresholds(db, body.thresholds, user.id)
    db.commit()
    return _out(db)
