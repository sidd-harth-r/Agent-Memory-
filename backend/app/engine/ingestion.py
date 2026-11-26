"""Memory ingestion — the agent proposes, AgentMemory decides.

Candidate → Validation → Classification → Importance → Confidence → Embedding → Duplicate detection
→ Conflict detection → Persistence decision → Active memory

Decisions: stored · merged · rejected · superseded · held_for_review. Every step is timed and recorded.
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, Unprocessable
from app.engine import embeddings, rules
from app.engine.engine_settings import get_thresholds
from app.models import (
    Agent,
    ConflictStatus,
    LifecycleStatus,
    Memory,
    MemoryConflict,
    MemoryEmbedding,
    MemoryRelationship,
    MemoryScope,
    MemoryType,
    MemoryVersion,
    Project,
    RelationshipKind,
    User,
    ValueSource,
)
from app.models.entities import RETRIEVABLE_STATUSES, utcnow
from app.schemas.api import IngestionResult, IngestionStep, MemoryCreate
from app.services import access
from app.services.events import record_event
from app.services.serializers import memory_out


@dataclass
class _Ctx:
    db: Session
    user: User
    candidate: MemoryCreate
    agent: Agent | None
    at: datetime
    is_seed: bool
    steps: list[IngestionStep] = field(default_factory=list)

    def step(self, name: str, outcome: str, detail: str, started: float) -> None:
        self.steps.append(IngestionStep(step=name, outcome=outcome, detail=detail, duration_ms=round((time.perf_counter() - started) * 1000, 2)))


def resolve_memory(db: Session, ref: str) -> Memory | None:
    """Look up a memory by UUID or by human code (M-0142)."""
    try:
        return db.get(Memory, uuid.UUID(ref))
    except ValueError:
        return db.scalar(select(Memory).where(Memory.code == ref.upper()))


_NEXT_CODE = text("SELECT nextval('memory_code_seq')")


def _next_code(db: Session) -> str:
    return f"M-{db.execute(_NEXT_CODE).scalar():04d}"


def _neighbours(db: Session, vec: list[float], scope: MemoryScope, project_id: uuid.UUID | None, owner_id: uuid.UUID, limit: int = 8):
    """Nearest existing memories in the same memory space (same project for shared; same owner for personal)."""
    space = (Memory.project_id == project_id) & (Memory.scope == MemoryScope.shared) if scope == MemoryScope.shared else (Memory.owner_id == owner_id) & (Memory.scope == MemoryScope.personal)
    dist = MemoryEmbedding.embedding.cosine_distance(vec)
    rows = db.execute(
        select(Memory, (1 - dist).label("sim")).join(MemoryEmbedding, MemoryEmbedding.memory_id == Memory.id)
        .where(space, Memory.status.in_(RETRIEVABLE_STATUSES)).order_by(dist).limit(limit)
    ).all()
    return [(m, float(s)) for m, s in rows]


# Pipeline order for event timestamps: events of one candidate share ctx.at, offset by a millisecond per step so
# "latest event" queries always see the final decision, not an arbitrary member of a tie.
_ORDER = {"created": 0, "validated": 1, "rejected": 1, "classified": 2, "scored": 3, "embedded": 4, "duplicate_detected": 5, "conflict_detected": 5, "persisted": 6, "superseded": 7}


def _at(ctx: _Ctx, kind: str) -> datetime:
    return ctx.at + timedelta(milliseconds=_ORDER.get(kind, 0))


def _event(ctx: _Ctx, kind: str, **kw) -> None:
    record_event(kind, actor_type="agent" if ctx.agent else "user", actor_id=ctx.agent.id if ctx.agent else ctx.user.id, at=_at(ctx, kind), is_seed=ctx.is_seed, **kw)


def _engine_event(ctx: _Ctx, kind: str, **kw) -> None:
    record_event(kind, actor_type="engine", at=_at(ctx, kind), is_seed=ctx.is_seed, **kw)


def ingest(db: Session, user: User, candidate: MemoryCreate, *, at: datetime | None = None, is_seed: bool = False) -> IngestionResult:
    at = at or utcnow()
    # ── Authorisation (before any work) ──
    agent = None
    if candidate.agent_id:
        agent = access.require_agent_usable(db, user, candidate.agent_id)
        if "memory_store" not in agent.permissions:
            raise Forbidden(f"{agent.name} does not have the memory_store permission.")
        if candidate.scope == MemoryScope.shared and candidate.project_id not in {p.id for p in agent.projects}:
            raise Forbidden(f"{agent.name} is not attached to that project.")
        if candidate.scope == MemoryScope.personal and agent.owner_id != user.id:
            raise Forbidden("Personal memories can only be stored through your own agents.")
    access.require_can_create_in(db, user, candidate.scope, candidate.project_id)
    ctx = _Ctx(db, user, candidate, agent, at, is_seed)
    title, content = candidate.title.strip(), candidate.content.strip()
    tags = sorted({t.strip().lower()[:64] for t in candidate.tags if t.strip()})

    # 1. Candidate + validation
    t0 = time.perf_counter()
    v = rules.validate(title, content)
    if not v.ok:
        _event(ctx, "created", project_id=candidate.project_id, summary=f"Candidate proposed: {title[:80]}", to_status="candidate", decision="Queued for validation")
        ctx.step("validation", "rejected", " ".join(v.reasons), t0)
        _engine_event(ctx, "rejected", project_id=candidate.project_id, summary=f"Candidate rejected: {title[:80]}", detail=" ".join(v.reasons), decision="Rejected at validation", from_status="candidate")
        return IngestionResult(decision="rejected", reason=" ".join(v.reasons), steps=ctx.steps)
    ctx.step("validation", "passed", "Length, content and secret checks passed", t0)

    # 2. Classification
    t0 = time.perf_counter()
    if candidate.type:
        type_code, type_source, cls_detail = candidate.type, ValueSource.provided, f"Provided as {candidate.type}"
    else:
        type_code, cls_conf = rules.classify(title, content)
        type_source, cls_detail = ValueSource.computed, f"Inferred {type_code} (classifier confidence {cls_conf:.2f})"
    mtype = db.get(MemoryType, type_code)
    if mtype is None:
        raise Unprocessable(f"Unknown memory type {type_code}.")
    ctx.step("classification", type_code, cls_detail, t0)

    # 3–4. Importance and confidence
    t0 = time.perf_counter()
    imp_computed, imp_parts = rules.score_importance(mtype.base_importance, title, content, tags)
    importance = candidate.importance if candidate.importance is not None else imp_computed
    ctx.step("importance", f"{importance:.2f}", f"computed {imp_computed:.2f} ({'provided value used' if candidate.importance is not None else 'computed value used'}); {imp_parts}", t0)
    t0 = time.perf_counter()
    conf_computed, conf_parts = rules.score_confidence(title, content, agent_type=agent.agent_type if agent else None)
    confidence = rules.effective(candidate.confidence, conf_computed)
    ctx.step("confidence", f"{confidence:.2f}", f"computed {conf_computed:.2f}, provided {candidate.confidence if candidate.confidence is not None else '—'}; {conf_parts}", t0)

    # 5. Embedding
    t0 = time.perf_counter()
    vec = embeddings.embed_passage(embeddings.passage_text(title, content))
    chash = embeddings.content_hash(title, content)
    einfo = embeddings.info()
    ctx.step("embedding", "generated", f"{einfo.model_name} · {einfo.dimensions} dimensions", t0)

    thresholds = get_thresholds(db)
    neighbours = _neighbours(db, vec, candidate.scope, candidate.project_id, user.id)

    # 6. Duplicate detection
    t0 = time.perf_counter()
    exact = next((m for m, _ in neighbours if m.content_hash == chash), None) or db.scalar(
        select(Memory).where(Memory.content_hash == chash, Memory.status.in_(RETRIEVABLE_STATUSES), Memory.project_id == candidate.project_id, Memory.scope == candidate.scope)
    )
    if exact is not None and access.can_read_memory(db, user, exact):
        _event(ctx, "created", project_id=candidate.project_id, summary=f"Candidate proposed: {title[:80]}", to_status="candidate", decision="Queued for validation")
        ctx.step("duplicate_check", "exact_duplicate", f"Identical to {exact.code}", t0)
        _engine_event(ctx, "duplicate_detected", memory_id=exact.id, memory_code=exact.code, project_id=exact.project_id, related_memory_id=exact.id, related_memory_code=exact.code, similarity=1.0,
                      summary=f"Candidate is identical to {exact.code}", detail="Same normalised title and content.", decision="Rejected as exact duplicate")
        return IngestionResult(decision="rejected", reason=f"Exact duplicate of {exact.code}.", memory=memory_out(db, exact), related_memory=exact.code, similarity=1.0, steps=ctx.steps)

    related: list[tuple[Memory, float]] = []
    for m, sim in neighbours:
        verdict = rules.duplicate_verdict(sim, title, content, m.title, m.content, sim_threshold=thresholds["duplicate_similarity"], lexical_threshold=thresholds["duplicate_lexical"])
        if verdict.is_duplicate:
            # Merge: no new memory. Corroboration from another source raises confidence slightly; tags are unioned.
            corroborated = m.agent_id != (agent.id if agent else None) or m.owner_id != user.id
            m.tags = sorted(set(m.tags) | set(tags))
            if corroborated:
                m.confidence_computed = round(min(0.98, m.confidence_computed + 0.03), 3)
                if m.confidence_provided is None:
                    m.confidence = m.confidence_computed
            db.commit()
            _event(ctx, "created", project_id=candidate.project_id, summary=f"Candidate proposed: {title[:80]}", to_status="candidate", decision="Queued for validation")
            ctx.step("duplicate_check", "merged", f"Duplicate of {m.code}: {verdict.reason}", t0)
            _engine_event(ctx, "duplicate_detected", memory_id=m.id, memory_code=m.code, project_id=m.project_id, related_memory_id=m.id, related_memory_code=m.code, similarity=round(sim, 3),
                          summary=f"Candidate “{title[:60]}” duplicates {m.code}", detail=verdict.reason,
                          decision=f"Merged into {m.code}" + ("; corroboration raised confidence" if corroborated else ""))
            return IngestionResult(decision="merged", reason=f"Duplicate of {m.code} ({verdict.reason}).", memory=memory_out(db, m), related_memory=m.code, similarity=round(sim, 3), steps=ctx.steps)
        if sim >= 0.80:
            related.append((m, sim))
    ctx.step("duplicate_check", "none", f"Nearest existing memory similarity {neighbours[0][1]:.2f}" if neighbours else "No existing memories in this space", t0)

    # 7. Conflict detection
    t0 = time.perf_counter()
    explicit = resolve_memory(db, candidate.supersedes) if candidate.supersedes else None
    if candidate.supersedes and (explicit is None or not access.can_read_memory(db, user, explicit)):
        raise NotFound(f"Memory {candidate.supersedes} to supersede was not found.")
    conflict_target: tuple[Memory, float, str] | None = None
    if explicit is not None:
        sim = next((s for m, s in neighbours if m.id == explicit.id), None)
        conflict_target = (explicit, sim if sim is not None else 0.0, "Candidate declares that it replaces this memory.")
    else:
        for m, sim in neighbours:
            cv = rules.conflict_verdict(sim, f"{title} {content}", f"{m.title} {m.content}", sim_threshold=thresholds["conflict_similarity"])
            if cv.is_conflict:
                conflict_target = (m, sim, cv.reason)
                break
    ctx.step("conflict_check", "conflict" if conflict_target else "none", conflict_target[2] if conflict_target else "No contradicting memory found", t0)

    # 8. Persistence decision
    t0 = time.perf_counter()
    decision = "stored"
    status = LifecycleStatus.active
    if conflict_target is not None:
        old, _, _ = conflict_target
        if explicit is not None and old.status in RETRIEVABLE_STATUSES and rules.may_supersede(confidence, old.confidence, thresholds["conflict_confidence_margin"]):
            access.require_memory_write(db, user, old)
            decision = "superseded"
        else:
            decision, status = "held_for_review", LifecycleStatus.validated if explicit is not None else LifecycleStatus.active
    mem = Memory(
        code=_next_code(db), title=title, content=content, content_hash=chash, type_code=type_code, type_source=type_source,
        scope=candidate.scope, project_id=candidate.project_id, owner_id=user.id, agent_id=agent.id if agent else None,
        status=status, status_changed_at=at, importance=importance, importance_computed=imp_computed,
        importance_source=ValueSource.provided if candidate.importance is not None else ValueSource.computed,
        confidence=confidence, confidence_computed=conf_computed, confidence_provided=candidate.confidence,
        tags=tags, version=1, is_seed=is_seed, created_at=at, updated_at=at,
    )
    db.add(mem)
    db.flush()
    db.add(MemoryEmbedding(memory_id=mem.id, embedding=vec, model_name=einfo.model_name, model_revision=einfo.model_revision, dimensions=einfo.dimensions, content_hash=chash, created_at=at))
    db.add(MemoryVersion(memory_id=mem.id, version=1, title=title, content=content, importance=importance, confidence=confidence, tags=tags,
                         change_note="Initial version", changed_by_user_id=user.id, changed_by_agent_id=agent.id if agent else None, created_at=at))
    for m, sim in related:
        db.add(MemoryRelationship(source_id=mem.id, target_id=m.id, kind=RelationshipKind.related, score=round(sim, 3), created_at=at))
    conflict_id = None
    reason = "Validated, scored, embedded; no duplicate or conflict."
    if conflict_target is not None:
        old, sim, why = conflict_target
        conflict = MemoryConflict(existing_memory_id=old.id, new_memory_id=mem.id, candidate_title=title, candidate_content=content, similarity=round(sim, 3), reason=why, detected_at=at)
        db.add(conflict)
        db.add(MemoryRelationship(source_id=mem.id, target_id=old.id, kind=RelationshipKind.conflicts_with, score=round(sim, 3), created_at=at))
        if decision == "superseded":
            old.status, old.status_changed_at, old.superseded_by_id = LifecycleStatus.superseded, at, mem.id
            conflict.status, conflict.resolved_at, conflict.resolution_note = ConflictStatus.resolved_superseded, at, f"Newer memory with confidence {confidence:.2f} ≥ {old.confidence:.2f} − margin"
            db.add(MemoryRelationship(source_id=mem.id, target_id=old.id, kind=RelationshipKind.supersedes, score=round(sim, 3), created_at=at))
            reason = f"Supersedes {old.code}: newer and confidence {confidence:.2f} ≥ {old.confidence:.2f} − {thresholds['conflict_confidence_margin']}."
        else:
            reason = (f"Conflicts with {old.code} but confidence {confidence:.2f} is below {old.confidence:.2f} − margin; held for review." if explicit is not None
                      else f"Possible conflict with {old.code}; both kept and the conflict is open for review.")
        db.flush()
        conflict_id = conflict.id
    project = db.get(Project, candidate.project_id) if candidate.project_id else None
    if project:
        project.last_activity_at = at
    if agent:
        agent.last_active_at = at
    db.commit()
    ctx.step("persistence", decision, reason, t0)

    # ── Events for the observatory ──
    pid = mem.project_id
    _event(ctx, "created", memory_id=mem.id, memory_code=mem.code, project_id=pid, summary=f"Candidate proposed via {'agent ' + agent.name if agent else 'REST'}: {title[:80]}", to_status="candidate", decision="Queued for validation")
    _engine_event(ctx, "validated", memory_id=mem.id, memory_code=mem.code, project_id=pid, from_status="candidate", to_status="validated", summary="Length, content and secret checks passed", decision="Valid")
    _engine_event(ctx, "classified", memory_id=mem.id, memory_code=mem.code, project_id=pid, summary=f"Classified as {type_code.replace('_', ' ')} ({type_source.value}), scope {mem.scope.value}", decision=type_code)
    _engine_event(ctx, "scored", memory_id=mem.id, memory_code=mem.code, project_id=pid, summary=f"Importance {importance:.2f} · confidence {confidence:.2f}", data={"importance": imp_parts, "confidence": conf_parts}, decision="Scored")
    _engine_event(ctx, "embedded", memory_id=mem.id, memory_code=mem.code, project_id=pid, summary=f"Embedding generated ({einfo.model_name}, {einfo.dimensions} dimensions)", decision="Embedded")
    if conflict_target is not None:
        old, sim, why = conflict_target
        _engine_event(ctx, "conflict_detected", memory_id=mem.id, memory_code=mem.code, project_id=pid, related_memory_id=old.id, related_memory_code=old.code, similarity=round(sim, 3),
                      summary=f"{mem.code} conflicts with {old.code}", detail=why, decision=reason)
    _engine_event(ctx, "persisted", memory_id=mem.id, memory_code=mem.code, project_id=pid, from_status="validated", to_status=mem.status.value,
                  summary=reason, decision={"stored": "Persist", "superseded": "Persist + supersede", "held_for_review": "Held for review"}[decision])
    if decision == "superseded":
        old = conflict_target[0]  # type: ignore[index]
        _engine_event(ctx, "superseded", memory_id=old.id, memory_code=old.code, project_id=old.project_id, from_status="active", to_status="superseded", related_memory_id=mem.id, related_memory_code=mem.code,
                      summary=f"{old.code} superseded by {mem.code}", detail="The old version is kept for history and excluded from adaptive retrieval.", decision="Superseded")
    return IngestionResult(decision=decision, reason=reason, memory=memory_out(db, mem), related_memory=conflict_target[0].code if conflict_target else None,
                           similarity=round(conflict_target[1], 3) if conflict_target else None, conflict_id=conflict_id, steps=ctx.steps)
