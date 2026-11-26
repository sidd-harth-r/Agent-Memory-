"""MongoDB event stream and trace storage. Best-effort: failures are logged, never block PostgreSQL writes."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING
from pymongo.errors import PyMongoError

from app.database.session import get_mongo

log = logging.getLogger("agentmemory.events")

_indexes_ready = False


def _db():
    global _indexes_ready
    m = get_mongo()
    if not _indexes_ready:
        try:
            m.retrieval_traces.create_index([("created_at", DESCENDING)])
            m.retrieval_traces.create_index([("agent_id", 1), ("created_at", DESCENDING)])
            m.retrieval_traces.create_index([("project_id", 1), ("created_at", DESCENDING)])
            m.retrieval_traces.create_index("user_id")
            m.memory_events.create_index([("created_at", DESCENDING)])
            m.memory_events.create_index([("memory_id", 1), ("created_at", DESCENDING)])
            m.memory_events.create_index([("project_id", 1), ("created_at", DESCENDING)])
            m.memory_events.create_index("kind")
            _indexes_ready = True
        except PyMongoError as e:
            log.warning("MongoDB index creation failed: %s", e)
    return m


def _s(v: Any) -> Any:
    return str(v) if isinstance(v, uuid.UUID) else v


def record_event(
    kind: str,
    *,
    memory_id: uuid.UUID | None = None,
    memory_code: str | None = None,
    project_id: uuid.UUID | None = None,
    actor_type: str = "engine",
    actor_id: uuid.UUID | None = None,
    summary: str = "",
    detail: str = "",
    decision: str = "",
    from_status: str | None = None,
    to_status: str | None = None,
    related_memory_id: uuid.UUID | None = None,
    related_memory_code: str | None = None,
    similarity: float | None = None,
    data: dict | None = None,
    at: datetime | None = None,
    is_seed: bool = False,
) -> None:
    doc = {
        "kind": kind,
        "memory_id": _s(memory_id),
        "memory_code": memory_code,
        "project_id": _s(project_id),
        "actor": {"type": actor_type, "id": _s(actor_id)},
        "summary": summary,
        "detail": detail,
        "decision": decision,
        "from_status": from_status,
        "to_status": to_status,
        "related_memory_id": _s(related_memory_id),
        "related_memory_code": related_memory_code,
        "similarity": similarity,
        "data": data or {},
        "created_at": at or datetime.now(timezone.utc),
        "is_seed": is_seed,
    }
    try:
        _db().memory_events.insert_one(doc)
    except PyMongoError as e:
        log.warning("Could not record %s event: %s", kind, e)


def save_trace(doc: dict) -> bool:
    try:
        _db().retrieval_traces.insert_one(doc)
        return True
    except PyMongoError as e:
        log.warning("Could not store retrieval trace %s: %s", doc.get("_id"), e)
        return False


def trace_counts(field: str) -> dict[str, int]:
    """Number of traces grouped by agent_id / project_id / user_id."""
    try:
        return {r["_id"]: r["n"] for r in _db().retrieval_traces.aggregate([{"$group": {"_id": f"${field}", "n": {"$sum": 1}}}]) if r["_id"]}
    except PyMongoError:
        return {}


def mongo():
    return _db()
