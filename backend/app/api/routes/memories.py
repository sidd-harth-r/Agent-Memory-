import uuid
from typing import Literal

from fastapi import APIRouter, Query, Response, status
from sqlalchemy import String, cast, func, or_, select

from app.api.deps import DB, CurrentUser, PagingDep
from app.engine import ingestion, lifecycle
from app.models import LifecycleStatus, Memory, MemoryScope
from app.schemas.api import (
    ConflictOut,
    ConflictResolveIn,
    ConsolidateIn,
    FeedbackIn,
    IngestionResult,
    MemoryCreate,
    MemoryDetailOut,
    MemoryOut,
    MemoryUpdate,
    Page,
)
from app.services import access
from app.services.events import mongo
from app.services.serializers import memory_detail_out, memory_out

router = APIRouter(prefix="/memories", tags=["memories"])

SortKey = Literal["updatedAt", "importance", "confidence", "createdAt", "accessCount"]
SORT_COLUMNS = {"updatedAt": Memory.updated_at, "importance": Memory.importance, "confidence": Memory.confidence, "createdAt": Memory.created_at, "accessCount": Memory.access_count}


@router.get("", response_model=Page[MemoryOut])
def list_memories(
    user: CurrentUser,
    db: DB,
    paging: PagingDep,
    search: str | None = Query(None, max_length=200),
    type: list[str] | None = Query(None),
    status_: list[LifecycleStatus] | None = Query(None, alias="status"),
    project: str = Query("all", description="'all', 'personal' or a project id"),
    scope: Literal["all", "personal", "shared"] = "all",
    min_importance: float = Query(0, ge=0, le=1, alias="minImportance"),
    min_confidence: float = Query(0, ge=0, le=1, alias="minConfidence"),
    sort_by: SortKey = Query("updatedAt", alias="sortBy"),
    sort_dir: Literal["asc", "desc"] = Query("desc", alias="sortDir"),
):
    pids = access.member_project_ids(db, user.id)
    q = select(Memory).where(access.readable_memory_clause(user.id, pids))
    if search:
        like = f"%{search.strip()}%"
        q = q.where(or_(Memory.title.ilike(like), Memory.content.ilike(like), Memory.code.ilike(like), cast(Memory.tags, String).ilike(like)))
    if type:
        q = q.where(Memory.type_code.in_(type))
    if status_:
        q = q.where(Memory.status.in_(status_))
    if project == "personal":
        q = q.where(Memory.scope == MemoryScope.personal)
    elif project != "all":
        q = q.where(Memory.project_id == uuid.UUID(project))
    if scope != "all":
        q = q.where(Memory.scope == MemoryScope(scope))
    q = q.where(Memory.importance >= min_importance, Memory.confidence >= min_confidence)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    col = SORT_COLUMNS[sort_by]
    q = q.order_by(col.asc() if sort_dir == "asc" else col.desc(), Memory.code.desc()).offset(paging.offset).limit(paging.page_size)
    return Page(items=[memory_out(db, m) for m in db.scalars(q)], total=total, page=paging.page, page_size=paging.page_size)


@router.post("", response_model=IngestionResult, status_code=status.HTTP_201_CREATED)
def create_memory(body: MemoryCreate, user: CurrentUser, db: DB, response: Response):
    """Submit a candidate memory. The Memory Engine decides: stored, merged, rejected, superseded or held for review."""
    result = ingestion.ingest(db, user, body)
    if result.decision in ("merged", "rejected"):
        response.status_code = status.HTTP_200_OK
    return result


@router.get("/conflicts", response_model=list[ConflictOut])
def list_conflicts(user: CurrentUser, db: DB, status_: str | None = Query(None, alias="status")):
    out = []
    for c in lifecycle.list_conflicts(db, user, status_):
        codes = dict(db.execute(select(Memory.id, Memory.code).where(Memory.id.in_([c.existing_memory_id] + ([c.new_memory_id] if c.new_memory_id else [])))).all())
        out.append(ConflictOut(id=c.id, existing_memory=codes[c.existing_memory_id], new_memory=codes.get(c.new_memory_id), candidate_title=c.candidate_title, similarity=c.similarity,
                               reason=c.reason, status=c.status, resolution_note=c.resolution_note, detected_at=c.detected_at, resolved_at=c.resolved_at))
    return out


@router.post("/conflicts/{conflict_id}/resolve", response_model=ConflictOut)
def resolve_conflict(conflict_id: uuid.UUID, body: ConflictResolveIn, user: CurrentUser, db: DB):
    lifecycle.resolve_conflict(db, user, conflict_id, body)
    return next(c for c in list_conflicts(user, db, None) if c.id == conflict_id)


@router.post("/consolidate", response_model=MemoryOut, status_code=status.HTTP_201_CREATED)
def consolidate(body: ConsolidateIn, user: CurrentUser, db: DB):
    return memory_out(db, lifecycle.consolidate(db, user, body))


@router.post("/decay")
def decay(user: CurrentUser, db: DB, dry_run: bool = Query(True, alias="dryRun")):
    rows = lifecycle.run_decay(db, user, dry_run=dry_run)
    return {"dryRun": dry_run, "memories": [{"code": m.code, "title": m.title, "importance": m.importance} for m in rows]}


@router.get("/{ref}", response_model=MemoryDetailOut)
def get_memory(ref: str, user: CurrentUser, db: DB):
    return memory_detail_out(db, access.require_memory_read(db, user, ingestion.resolve_memory(db, ref)))


@router.patch("/{ref}", response_model=MemoryDetailOut)
def update_memory(ref: str, body: MemoryUpdate, user: CurrentUser, db: DB):
    return memory_detail_out(db, lifecycle.update_memory(db, user, ref, body))


@router.delete("/{ref}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(ref: str, user: CurrentUser, db: DB):
    lifecycle.delete_memory(db, user, ref)


@router.post("/{ref}/feedback", response_model=MemoryOut)
def feedback(ref: str, body: FeedbackIn, user: CurrentUser, db: DB):
    return memory_out(db, lifecycle.give_feedback(db, user, ref, body))


@router.get("/{ref}/history")
def history(ref: str, user: CurrentUser, db: DB):
    """Lifecycle events involving this memory (as subject or as related memory), newest first."""
    m = access.require_memory_read(db, user, ingestion.resolve_memory(db, ref))
    from app.api.routes.observability import event_out

    docs = mongo().memory_events.find({"$or": [{"memory_id": str(m.id)}, {"related_memory_id": str(m.id)}]}).sort("created_at", -1).limit(200)
    return [event_out(d) for d in docs]
