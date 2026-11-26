"""Runtime engine settings: defaults from app.config, overridden by rows in system_settings."""
from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from app.config import DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS
from app.engine.ranking import FACTORS
from app.models import SystemSetting
from app.models.entities import utcnow


def get_weights(db: Session) -> dict[str, float]:
    row = db.get(SystemSetting, "ranking.weights")
    w = dict(DEFAULT_WEIGHTS)
    if row:
        w.update({k: float(v) for k, v in row.value.items() if k in FACTORS})
    return w


def get_thresholds(db: Session) -> dict[str, float]:
    row = db.get(SystemSetting, "engine.thresholds")
    t = dict(DEFAULT_THRESHOLDS)
    if row:
        t.update({k: float(v) for k, v in row.value.items() if k in DEFAULT_THRESHOLDS})
    return t


def _put(db: Session, key: str, value: dict, user_id: uuid.UUID | None) -> None:
    row = db.get(SystemSetting, key)
    if row is None:
        db.add(SystemSetting(key=key, value=value, updated_by_user_id=user_id))
    else:
        row.value = value
        row.updated_at = utcnow()
        row.updated_by_user_id = user_id


def set_weights(db: Session, weights: dict[str, float], user_id: uuid.UUID | None) -> None:
    _put(db, "ranking.weights", {f: float(weights[f]) for f in FACTORS}, user_id)


def set_thresholds(db: Session, thresholds: dict[str, float], user_id: uuid.UUID | None) -> None:
    merged = get_thresholds(db)
    merged.update({k: float(v) for k, v in thresholds.items() if k in DEFAULT_THRESHOLDS})
    _put(db, "engine.thresholds", merged, user_id)
