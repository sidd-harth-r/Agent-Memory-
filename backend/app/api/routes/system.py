"""System health: real checks against PostgreSQL, pgvector, MongoDB and the embedding model."""
import time

from fastapi import APIRouter
from sqlalchemy import text

from app.api.deps import DB
from app.config import settings
from app.services.events import mongo

router = APIRouter(prefix="/system", tags=["system"])


def _check(fn):
    t = time.perf_counter()
    try:
        detail = fn()
        return {"status": "ok", "latencyMs": round((time.perf_counter() - t) * 1000, 1), "detail": detail}
    except Exception as e:  # noqa: BLE001 - health must never raise
        return {"status": "down", "latencyMs": round((time.perf_counter() - t) * 1000, 1), "detail": type(e).__name__}


@router.get("/health")
def health(db: DB):
    from app.engine.embeddings import embedding_status

    postgres = _check(lambda: db.execute(text("SELECT version()")).scalar().split(",")[0])
    vector_sql = text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
    pgvector = _check(lambda: "vector " + str(db.execute(vector_sql).scalar()))
    mongodb = _check(lambda: f"MongoDB {mongo().command('buildInfo')['version']}")
    pg_endpoint = "internal" if settings.is_production else settings.database_url.split("@")[-1]
    mongo_endpoint = "internal" if settings.is_production else settings.mongo_url.split("@")[-1] + "/" + settings.mongo_db
    mcp_component = (
        {"key": "mcp", "name": "MCP server", "role": "get_relevant_context, search_memories, propose_memory", "status": "ok", "latencyMs": 0, "detail": "Remote Streamable HTTP", "endpoint": settings.mcp_public_url}
        if settings.mcp_public_url
        else {"key": "mcp", "name": "MCP server", "role": "get_relevant_context, search_memories, propose_memory", "status": "ok", "latencyMs": 0, "detail": "STDIO / Streamable HTTP", "endpoint": "/mcp"}
    )
    components = [
        {"key": "postgres", "name": "PostgreSQL", "role": "Users, agents, projects, memories, versions", **postgres, "endpoint": pg_endpoint},
        {"key": "pgvector", "name": "pgvector", "role": "Embedding storage and similarity search", **pgvector, "endpoint": "HNSW · vector_cosine_ops"},
        {"key": "mongodb", "name": "MongoDB", "role": "Retrieval traces and memory events", **mongodb, "endpoint": mongo_endpoint},
        {"key": "embedding", "name": "Embedding model", "role": "Memory and query embeddings", **embedding_status(), "endpoint": settings.embedding_model},
        {"key": "rest", "name": "REST API", "role": f"{settings.api_prefix} endpoints", "status": "ok", "latencyMs": 0, "detail": "Serving this request", "endpoint": settings.api_prefix},
        mcp_component,
    ]
    overall = "ok" if all(c["status"] in ("ok", "not_implemented", "loading") for c in components) else "degraded"
    return {"status": overall, "components": components}
