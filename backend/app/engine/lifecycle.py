"""Lifecycle operations after ingestion: update (versioning), delete, feedback, consolidation, decay, conflict resolution.

Nothing is silently destroyed: updates keep every version, deletes are soft, decay requires low importance AND no
recent use (never age alone), and supersession keeps the old memory for history.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, Unprocessable
from app.engine import embeddings, rules
from app.engine.engine_settings import get_thresholds
from app.engine.ingestion import _next_code, resolve_memory
from app.models import (
    ConflictStatus,
    FeedbackSignal,
    LifecycleStatus,
    Memory,
    MemoryAccessLog,
    MemoryConflict,
    MemoryConsolidation,
    MemoryEmbedding,
    MemoryFeedback,
    MemoryRelationship,
    MemoryScope,
    MemoryVersion,
    RelationshipKind,
    User,
    ValueSource,
)
from app.models.entities import RETRIEVABLE_STATUSES, utcnow
from app.schemas.api import ConflictResolveIn, ConsolidateIn, FeedbackIn, MemoryUpdate
from app.services import access
from app.services.events import record_event


def _require(db: Session, user: User, ref: str) -> Memory:
    return access.require_memory_read(db, user, resolve_memory(db, ref))


def update_memory(db: Session, user: User, ref: str, body: MemoryUpdate, *, at: datetime | None = None) -> Memory:
    at = at or utcnow()
    m = _require(db, user, ref)
    access.require_memory_write(db, user, m)
    if m.status in (LifecycleStatus.deleted, LifecycleStatus.superseded, LifecycleStatus.consolidated):
        raise Unprocessable(f"A {m.status.value} memory cannot be edited; create a new memory instead.")
    title = (body.title if body.title is not None else m.title).strip()
    content = (body.content if body.content is not None else m.content).strip()
    v = rules.validate(title, content)
    if not v.ok:
        raise Unprocessable(" ".join(v.reasons))
    if body.scope is not None or body.project_id is not None:
        scope = body.scope or m.scope
        access.require_can_create_in(db, user, scope, body.project_id if body.project_id is not None else m.project_id)
        m.scope = scope
        if body.project_id is not None:
            m.project_id = body.project_id
    text_changed = title != m.title or content != m.content
    m.title, m.content = title, content
    if body.type is not None:
        m.type_code, m.type_source = body.type, ValueSource.provided
    if body.tags is not None:
        m.tags = sorted({t.strip().lower()[:64] for t in body.tags if t.strip()})
    if body.importance is not None:
        m.importance, m.importance_source = body.importance, ValueSource.provided
    if body.confidence is not None:
        m.confidence_provided = body.confidence
        m.confidence = rules.effective(body.confidence, m.confidence_computed)
    if text_changed:
        chash = embeddings.content_hash(title, content)
        vec = embeddings.embed_passage(embeddings.passage_text(title, content))
        info = embeddings.info()
        e = db.get(MemoryEmbedding, m.id)
        e.embedding, e.content_hash, e.model_name, e.model_revision, e.dimensions, e.created_at = vec, chash, info.model_name, info.model_revision, info.dimensions, at
        m.content_hash = chash
    m.version += 1
    prev_status = m.status
    if m.status == LifecycleStatus.active:
        m.status, m.status_changed_at = LifecycleStatus.updated, at
    m.updated_at = at
    db.add(MemoryVersion(memory_id=m.id, version=m.version, title=title, content=content, importance=m.importance, confidence=m.confidence,
                         tags=m.tags, change_note=body.note or "Edited", changed_by_user_id=user.id, created_at=at))
    db.commit()
    record_event("updated", memory_id=m.id, memory_code=m.code, project_id=m.project_id, actor_type="user", actor_id=user.id, at=at,
                 from_status=prev_status.value, to_status=m.status.value, summary=f"{user.display_name} saved version {m.version}" + (" (re-embedded)" if text_changed else ""),
                 detail=body.note, decision=f"Version {m.version} persisted")
    return m


def delete_memory(db: Session, user: User, ref: str, *, at: datetime | None = None) -> Memory:
    at = at or utcnow()
    m = _require(db, user, ref)
    access.require_memory_write(db, user, m)
    if m.status == LifecycleStatus.deleted:
        return m
    prev = m.status
    m.status, m.status_changed_at, m.updated_at = LifecycleStatus.deleted, at, at
    db.commit()
    record_event("deleted", memory_id=m.id, memory_code=m.code, project_id=m.project_id, actor_type="user", actor_id=user.id, at=at, from_status=prev.value, to_status="deleted",
                 summary=f"Deleted by {user.display_name}", decision="Excluded from retrieval; versions kept for audit")
    return m


FEEDBACK_ADJUST = {FeedbackSignal.useful: 0.02, FeedbackSignal.not_useful: -0.02, FeedbackSignal.incorrect: -0.10, FeedbackSignal.outdated: 0.0}


def give_feedback(db: Session, user: User, ref: str, body: FeedbackIn, *, at: datetime | None = None) -> Memory:
    at = at or utcnow()
    m = _require(db, user, ref)
    if body.agent_id:
        agent = access.require_agent_usable(db, user, body.agent_id)
        if "memory_feedback" not in agent.permissions:
            raise Forbidden(f"{agent.name} does not have the memory_feedback permission.")
    db.add(MemoryFeedback(memory_id=m.id, user_id=user.id, agent_id=body.agent_id, trace_code=body.trace_code, signal=body.signal, comment=body.comment, created_at=at))
    delta = FEEDBACK_ADJUST[body.signal]
    m.confidence_computed = round(min(0.98, max(0.05, m.confidence_computed + delta)), 3)
    m.confidence = rules.effective(m.confidence_provided, m.confidence_computed)
    db.commit()
    record_event("feedback", memory_id=m.id, memory_code=m.code, project_id=m.project_id, actor_type="agent" if body.agent_id else "user", actor_id=body.agent_id or user.id, at=at,
                 summary=f"Feedback “{body.signal.value}”" + (f": {body.comment}" if body.comment else ""),
                 decision="Flagged for review as outdated" if body.signal == FeedbackSignal.outdated else f"Confidence {delta:+.2f} → {m.confidence:.2f}")
    return m


def consolidate(db: Session, user: User, body: ConsolidateIn, *, at: datetime | None = None, is_seed: bool = False) -> Memory:
    at = at or utcnow()
    sources = [_require(db, user, r) for r in body.source_ids]
    if len({s.id for s in sources}) < 2:
        raise Unprocessable("Consolidation needs at least two distinct memories.")
    for s in sources:
        access.require_memory_write(db, user, s)
        if s.status not in RETRIEVABLE_STATUSES:
            raise Unprocessable(f"{s.code} is {s.status.value} and cannot be consolidated.")
    spaces = {(s.scope, s.project_id) for s in sources}
    if len(spaces) != 1:
        raise Unprocessable("All memories must be in the same project and scope.")
    scope, project_id = spaces.pop()
    v = rules.validate(body.title, body.content)
    if not v.ok:
        raise Unprocessable(" ".join(v.reasons))
    vec = embeddings.embed_passage(embeddings.passage_text(body.title, body.content))
    info = embeddings.info()
    chash = embeddings.content_hash(body.title, body.content)
    importance = max(s.importance for s in sources)
    conf_computed = round(min(0.98, max(s.confidence_computed for s in sources) + 0.03), 3)
    first = sources[0]
    result = Memory(
        code=_next_code(db), title=body.title.strip(), content=body.content.strip(), content_hash=chash, type_code=first.type_code, type_source=ValueSource.computed,
        scope=scope, project_id=project_id, owner_id=user.id, agent_id=None, status=LifecycleStatus.active, status_changed_at=at,
        importance=importance, importance_computed=importance, importance_source=ValueSource.computed, confidence=conf_computed, confidence_computed=conf_computed,
        tags=sorted({t for s in sources for t in s.tags} | {"consolidated"}), version=1, is_seed=is_seed, created_at=at, updated_at=at,
    )
    db.add(result)
    db.flush()
    db.add(MemoryEmbedding(memory_id=result.id, embedding=vec, model_name=info.model_name, model_revision=info.model_revision, dimensions=info.dimensions, content_hash=chash, created_at=at))
    db.add(MemoryVersion(memory_id=result.id, version=1, title=result.title, content=result.content, importance=importance, confidence=conf_computed, tags=result.tags,
                         change_note=f"Consolidated from {', '.join(s.code for s in sources)}", changed_by_user_id=user.id, created_at=at))
    for s in sources:
        s.status, s.status_changed_at, s.consolidated_into_id = LifecycleStatus.consolidated, at, result.id
        db.add(MemoryRelationship(source_id=s.id, target_id=result.id, kind=RelationshipKind.consolidated_into, created_at=at))
    db.add(MemoryConsolidation(result_memory_id=result.id, source_memory_ids=[s.id for s in sources], reason=body.reason, created_by_user_id=user.id, created_at=at))
    db.commit()
    codes = ", ".join(s.code for s in sources)
    record_event("consolidated", memory_id=result.id, memory_code=result.code, project_id=project_id, actor_type="user", actor_id=user.id, at=at, is_seed=is_seed,
                 from_status="active", to_status="consolidated", related_memory_id=sources[0].id, related_memory_code=sources[0].code,
                 summary=f"{codes} consolidated into {result.code}", detail=body.reason, decision="Consolidated; source memories retained as history")
    return result


def run_decay(db: Session, user: User, *, dry_run: bool = True, now: datetime | None = None) -> list[Memory]:
    """Decay = low importance AND not used recently AND not new. Age alone never decays a memory."""
    now = now or utcnow()
    t = get_thresholds(db)
    idle = now - timedelta(days=t["decay_idle_days"])
    managed = [pid for pid in access.member_project_ids(db, user.id) if access.project_role(db, user.id, pid) in access.MANAGE_ROLES]
    in_scope = ((Memory.scope == MemoryScope.personal) & (Memory.owner_id == user.id)) | ((Memory.scope == MemoryScope.shared) & Memory.project_id.in_(managed or [uuid.uuid4()]))
    last_use = select(func.max(MemoryAccessLog.accessed_at)).where(MemoryAccessLog.memory_id == Memory.id).scalar_subquery()
    rows = db.scalars(
        select(Memory).where(in_scope, Memory.status.in_(RETRIEVABLE_STATUSES), Memory.importance <= t["decay_max_importance"], Memory.created_at < idle,
                             func.coalesce(last_use, Memory.created_at) < idle)
    ).all()
    if not dry_run:
        for m in rows:
            prev = m.status
            m.status, m.status_changed_at = LifecycleStatus.decayed, now
            record_event("decayed", memory_id=m.id, memory_code=m.code, project_id=m.project_id, actor_type="engine", at=now, from_status=prev.value, to_status="decayed",
                         summary=f"Importance {m.importance:.2f}, unused for {t['decay_idle_days']:.0f}+ days", detail="Decayed score fell below the retention threshold.", decision="Decayed")
        db.commit()
    return list(rows)


def resolve_conflict(db: Session, user: User, conflict_id: uuid.UUID, body: ConflictResolveIn, *, at: datetime | None = None) -> MemoryConflict:
    at = at or utcnow()
    c = db.get(MemoryConflict, conflict_id)
    if c is None:
        raise NotFound("Conflict not found.")
    existing = access.require_memory_read(db, user, db.get(Memory, c.existing_memory_id))
    access.require_memory_write(db, user, existing)
    if c.status != ConflictStatus.open:
        raise Unprocessable("This conflict is already resolved.")
    new = db.get(Memory, c.new_memory_id) if c.new_memory_id else None
    if body.action == "supersede":
        if new is None:
            raise Unprocessable("There is no stored candidate to supersede with.")
        existing.status, existing.status_changed_at, existing.superseded_by_id = LifecycleStatus.superseded, at, new.id
        if new.status == LifecycleStatus.validated:
            new.status, new.status_changed_at = LifecycleStatus.active, at
        db.add(MemoryRelationship(source_id=new.id, target_id=existing.id, kind=RelationshipKind.supersedes, score=c.similarity, created_at=at))
        c.status = ConflictStatus.resolved_superseded
    elif body.action == "reject_new":
        if new is not None:
            new.status, new.status_changed_at = LifecycleStatus.deleted, at
        c.status = ConflictStatus.resolved_rejected
    else:
        if new is not None and new.status == LifecycleStatus.validated:
            new.status, new.status_changed_at = LifecycleStatus.active, at
        c.status = ConflictStatus.resolved_kept_both
    c.resolved_at, c.resolved_by_user_id, c.resolution_note = at, user.id, body.note
    db.commit()
    record_event("conflict_resolved", memory_id=existing.id, memory_code=existing.code, project_id=existing.project_id, actor_type="user", actor_id=user.id, at=at,
                 related_memory_id=new.id if new else None, related_memory_code=new.code if new else None, similarity=c.similarity,
                 summary=f"{user.display_name} resolved conflict: {body.action.replace('_', ' ')}", detail=body.note, decision=c.status.value)
    if body.action == "supersede" and new is not None:
        record_event("superseded", memory_id=existing.id, memory_code=existing.code, project_id=existing.project_id, actor_type="user", actor_id=user.id, at=at,
                     from_status="active", to_status="superseded", related_memory_id=new.id, related_memory_code=new.code,
                     summary=f"{existing.code} superseded by {new.code}", decision="Superseded")
    return c


def list_conflicts(db: Session, user: User, status: str | None = None) -> list[MemoryConflict]:
    pids = access.member_project_ids(db, user.id)
    visible = select(Memory.id).where(access.readable_memory_clause(user.id, pids))
    q = select(MemoryConflict).where(MemoryConflict.existing_memory_id.in_(visible))
    if status:
        q = q.where(MemoryConflict.status == status)
    return list(db.scalars(q.order_by(MemoryConflict.detected_at.desc())))
