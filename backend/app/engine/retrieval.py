"""Semantic retrieval: Query → Embedding → pgvector search (access-filtered in SQL) → adaptive ranking → Top-K → trace."""
from __future__ import annotations

import time
import uuid
from datetime import datetime

from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session

from app.config import settings
from app.core.errors import Forbidden
from app.engine import embeddings
from app.engine.engine_settings import get_thresholds, get_weights
from app.engine.ranking import FACTORS, Candidate, normalize_weights, rank
from app.models import Agent, Memory, MemoryAccessLog, MemoryEmbedding, MemoryScope, Project, User
from app.models.entities import EMBEDDED_STATUSES, utcnow
from app.schemas.api import RankedCandidate, ScoreComponents, SearchRequest, SearchResponse, StageOut, Weights
from app.services import access
from app.services.events import save_trace

_NEXT_TRACE = text("SELECT nextval('trace_code_seq')")


def _scope_clause(user: User, project_ids: list[uuid.UUID], personal: bool, only_project: uuid.UUID | None):
    parts = []
    shared_ids = [p for p in project_ids if only_project is None or p == only_project]
    if shared_ids:
        parts.append(and_(Memory.scope == MemoryScope.shared, Memory.project_id.in_(shared_ids)))
    if personal:
        personal_clause = and_(Memory.scope == MemoryScope.personal, Memory.owner_id == user.id)
        if only_project is not None:
            personal_clause = and_(personal_clause, Memory.project_id == only_project)
        parts.append(personal_clause)
    return or_(*parts) if parts else None


def search(db: Session, user: User, req: SearchRequest, *, at: datetime | None = None, is_seed: bool = False) -> SearchResponse:
    t_start = time.perf_counter()
    now = at or utcnow()
    agent: Agent | None = None
    if req.agent_id:
        agent = access.require_agent_usable(db, user, req.agent_id)
        if "memory_search" not in agent.permissions:
            raise Forbidden(f"{agent.name} does not have the memory_search permission.")
    if req.project_id:
        access.require_project(db, user, req.project_id)
    weights = req.weights.model_dump() if req.weights else get_weights(db)
    half_life = get_thresholds(db)["recency_half_life_days"]
    stages: list[StageOut] = []

    # 1. Query embedding
    t = time.perf_counter()
    qvec = embeddings.embed_query(req.query)
    info = embeddings.info()
    stages.append(StageOut(key="embed", label="Query embedding", duration_ms=round((time.perf_counter() - t) * 1000, 2), detail=f"{info.model_name} · {info.dimensions} dimensions"))

    # 2. Vector search with the access filter inside the SQL
    t = time.perf_counter()
    project_ids, personal = access.effective_search_scope(db, user, agent)
    scope = _scope_clause(user, project_ids, personal, req.project_id)
    embedded = Memory.status.in_(EMBEDDED_STATUSES)
    type_filter = Memory.type_code.in_(req.memory_types) if req.memory_types else None
    indexed = db.scalar(select(func.count()).select_from(MemoryEmbedding).join(Memory).where(embedded)) or 0
    rows = []
    if scope is not None:
        db.execute(text(f"SET LOCAL hnsw.ef_search = {int(settings.hnsw_ef_search)}"))
        db.execute(text("SET LOCAL hnsw.iterative_scan = relaxed_order"))
        dist = MemoryEmbedding.embedding.cosine_distance(qvec)
        q = select(Memory, (1 - dist).label("sim")).join(MemoryEmbedding, MemoryEmbedding.memory_id == Memory.id).where(embedded, scope)
        if type_filter is not None:
            q = q.where(type_filter)
        rows = db.execute(q.order_by(dist).limit(settings.retrieval_candidate_pool)).all()
    rows = [(m, float(s)) for m, s in rows if float(s) >= settings.retrieval_similarity_floor]
    stages.append(StageOut(key="vector", label="Vector search", duration_ms=round((time.perf_counter() - t) * 1000, 2),
                           detail=f"pgvector HNSW cosine search over {indexed} vectors → {len(rows)} candidates"))

    # 3. Access control accounting (the filter itself ran in SQL above)
    t = time.perf_counter()
    visible = db.scalar(select(func.count()).select_from(MemoryEmbedding).join(Memory).where(embedded, scope)) if scope is not None else 0
    blocked = indexed - (visible or 0)
    who = f"{agent.name} (for {user.display_name})" if agent else user.display_name
    stages.append(StageOut(key="access", label="Access control", duration_ms=round((time.perf_counter() - t) * 1000, 2),
                           detail=f"{blocked} memories outside {who}'s scope excluded in SQL"))

    # 4. Adaptive ranking
    t = time.perf_counter()
    replaced = {m.id: (m.superseded_by_id or m.consolidated_into_id) for m, _ in rows}
    codes = {i: c for i, c in db.execute(select(Memory.id, Memory.code).where(Memory.id.in_([v for v in replaced.values() if v]))).all()} if any(replaced.values()) else {}
    cands = [
        Candidate(memory_id=str(m.id), code=m.code, status=m.status.value, similarity=s, importance=m.importance, confidence=m.confidence,
                  updated_at=m.updated_at, access_count=m.access_count, replaced_by=codes.get(replaced[m.id]))
        for m, s in rows
    ]
    ranked = rank(cands, weights, now=now, half_life_days=half_life, top_k=req.top_k)
    filtered = sum(1 for c in ranked if c.filtered_reason)
    stages.append(StageOut(key="rank", label="Adaptive ranking", duration_ms=round((time.perf_counter() - t) * 1000, 2),
                           detail=f"Weighted score over 5 normalised factors; {filtered} outdated candidate(s) filtered"))

    # 5. Top-K + trace
    t = time.perf_counter()
    selected = [c for c in ranked if c.selected]
    trace_code = None
    if req.record_trace:
        trace_code = f"TR-{db.execute(_NEXT_TRACE).scalar()}"
        for c in selected:
            db.add(MemoryAccessLog(memory_id=uuid.UUID(c.memory_id), user_id=user.id, agent_id=agent.id if agent else None, trace_code=trace_code,
                                   rank=c.adaptive_rank, final_score=round(c.final_score, 4), accessed_at=now))
            mem = db.get(Memory, uuid.UUID(c.memory_id))
            mem.access_count += 1
            mem.last_accessed_at = now
        if agent:
            agent.last_active_at = now
        if req.project_id:
            p = db.get(Project, req.project_id)
            p.last_activity_at = now
        db.commit()
    stages.append(StageOut(key="topk", label="Top-K selection", duration_ms=round((time.perf_counter() - t) * 1000, 2), detail=f"{len(selected)} memories returned"))
    latency = round((time.perf_counter() - t_start) * 1000, 2)

    out = [
        RankedCandidate(memory_id=uuid.UUID(c.memory_id), code=c.code, scores=ScoreComponents(**{f: round(c.scores[f], 4) for f in FACTORS}), cosine=round(c.similarity, 4),
                        final_score=round(c.final_score, 4), baseline_rank=c.baseline_rank, adaptive_rank=c.adaptive_rank, selected=c.selected, filtered_reason=c.filtered_reason)
        for c in ranked
    ]
    trace_project = req.project_id or (next((m.project_id for m, _ in rows if m.project_id and str(m.id) == selected[0].memory_id), None) if selected else None)
    if trace_code:
        save_trace({
            "_id": trace_code, "uuid": str(uuid.uuid4()), "query": req.query, "user_id": str(user.id), "agent_id": str(agent.id) if agent else None,
            "project_id": str(trace_project) if trace_project else None, "top_k": req.top_k, "status": "success", "error": None,
            "weights": normalize_weights(weights), "embedding_model": info.model_name, "indexed": indexed, "blocked_by_access": blocked,
            "stages": [s.model_dump() for s in stages],
            "candidates": [{**c.model_dump(mode="json"), "memory_id": str(c.memory_id)} for c in out],
            "latency_ms": latency, "created_at": now, "is_seed": is_seed,
        })
    return SearchResponse(trace_code=trace_code, query=req.query, candidates=out, indexed=indexed, blocked_by_access=blocked, stages=stages,
                          latency_ms=latency, weights=Weights(**weights), embedding_model=info.model_name)
