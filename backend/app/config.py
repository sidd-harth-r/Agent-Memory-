"""Central configuration. Every tunable lives here; modules import `settings`, never env vars directly."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


# Default adaptive-ranking weights (PRD FR-06). Overridable at runtime via system_settings.
DEFAULT_WEIGHTS = {"similarity": 0.45, "importance": 0.20, "recency": 0.15, "confidence": 0.12, "access": 0.08}

DEFAULT_THRESHOLDS = {
    # cosine similarity at or above which a candidate is checked as a duplicate
    "duplicate_similarity": 0.92,
    # lexical overlap needed (with high cosine) before anything is merged — never merge on vectors alone
    "duplicate_lexical": 0.55,
    # cosine similarity at or above which a candidate is checked for conflicts
    "conflict_similarity": 0.72,
    # newer memory supersedes only if new.confidence >= old.confidence - margin
    "conflict_confidence_margin": 0.05,
    # recency factor half-life in days
    "recency_half_life_days": 21.0,
    # decay: only memories below this importance, unaccessed for decay_idle_days and older than that are decayed
    "decay_max_importance": 0.35,
    "decay_idle_days": 21,
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(BACKEND_DIR / ".env"), env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_name: str = "AgentMemory API"
    api_prefix: str = "/api/v1"
    log_level: str = "INFO"
    expose_docs: bool = True

    database_url: str
    test_database_url: str | None = None
    db_pool_size: int = 10
    db_max_overflow: int = 10
    db_pool_recycle: int = 1800

    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "agentmemory"
    test_mongo_db: str = "agentmemory_test"

    jwt_secret: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_expires_minutes: int = 720

    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dimensions: int = 384
    hf_home: str | None = None

    cors_origins: str = "http://localhost:5173"
    # Development: any port on the local machine (Vite moves to 5174+ when 5173 is busy). Set empty to disable.
    cors_origin_regex: str = r"^http://(localhost|127\.0\.0\.1|\[::1\]):\d+$"

    mcp_public_url: str | None = None

    retrieval_candidate_pool: int = 20
    # Measured on the labelled queries with bge-small: relevant p10 0.55 (min 0.49), irrelevant median 0.52.
    retrieval_similarity_floor: float = 0.50
    hnsw_ef_search: int = 40

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    s = Settings()  # type: ignore[call-arg]
    if s.hf_home:
        os.environ.setdefault("HF_HOME", s.hf_home)
    return s


settings = get_settings()
