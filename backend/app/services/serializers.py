"""ORM → schema conversion shared by routes."""
from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Agent,
    LifecycleStatus,
    Memory,
    MemoryAccessLog,
    MemoryEmbedding,
    MemoryRelationship,
    MemoryScope,
    Project,
    RelationshipKind,
    User,
)
from app.schemas.api import AccessOut, AgentOut, MemberOut, MemoryDetailOut, MemoryOut, MemoryVersionOut, ProjectOut, UserOut


def initials(name: str) -> str:
    parts = [p for p in name.split() if p]
    return ("".join(p[0] for p in parts[:2]) or "?").upper()


def user_out(u: User) -> UserOut:
    return UserOut(id=u.id, email=u.email, display_name=u.display_name, role_title=u.role_title, initials=initials(u.display_name), is_seed=u.is_seed, created_at=u.created_at)


def project_out(db: Session, p: Project, retrievals: int | None = None) -> ProjectOut:
    live = Memory.status != LifecycleStatus.deleted
    shared = db.scalar(select(func.count()).where(Memory.project_id == p.id, Memory.scope == MemoryScope.shared, live)) or 0
    personal = db.scalar(select(func.count()).where(Memory.project_id == p.id, Memory.scope == MemoryScope.personal, live)) or 0
    return ProjectOut(
        id=p.id, name=p.name, description=p.description, owner_id=p.owner_id, status=p.status,
        members=[MemberOut(user_id=m.user_id, role=m.role, added_at=m.added_at) for m in p.members],
        agent_ids=[a.id for a in p.agents], shared_memory_count=shared, personal_memory_count=personal,
        retrieval_count=retrievals or 0, is_seed=p.is_seed, created_at=p.created_at, last_activity_at=p.last_activity_at,
    )


def agent_out(db: Session, a: Agent, retrievals: int | None = None) -> AgentOut:
    contributed = db.scalar(select(func.count()).where(Memory.agent_id == a.id, Memory.status != LifecycleStatus.deleted)) or 0
    return AgentOut(
        id=a.id, name=a.name, agent_type=a.agent_type, description=a.description, owner_id=a.owner_id,
        project_ids=[p.id for p in a.projects], status=a.status, protocol=a.protocol, permissions=list(a.permissions),
        memories_contributed=contributed, retrieval_count=retrievals or 0, is_seed=a.is_seed,
        registered_at=a.registered_at, last_active_at=a.last_active_at,
    )


def _code(db: Session, mid: uuid.UUID | None) -> str | None:
    return db.scalar(select(Memory.code).where(Memory.id == mid)) if mid else None


def memory_out(db: Session, m: Memory) -> MemoryOut:
    supersedes = db.scalar(
        select(Memory.code).join(MemoryRelationship, MemoryRelationship.target_id == Memory.id)
        .where(MemoryRelationship.source_id == m.id, MemoryRelationship.kind == RelationshipKind.supersedes)
    )
    related_ids = db.scalars(
        select(MemoryRelationship.target_id).where(MemoryRelationship.source_id == m.id, MemoryRelationship.kind == RelationshipKind.related)
    ).all() + db.scalars(
        select(MemoryRelationship.source_id).where(MemoryRelationship.target_id == m.id, MemoryRelationship.kind == RelationshipKind.related)
    ).all()
    related = [c for c in db.scalars(select(Memory.code).where(Memory.id.in_(related_ids)))] if related_ids else []
    model = db.scalar(select(MemoryEmbedding.model_name).where(MemoryEmbedding.memory_id == m.id))
    return MemoryOut(
        id=m.id, code=m.code, title=m.title, content=m.content, type=m.type_code, type_source=m.type_source, scope=m.scope,
        project_id=m.project_id, owner_id=m.owner_id, agent_id=m.agent_id, status=m.status, status_changed_at=m.status_changed_at,
        importance=m.importance, importance_computed=m.importance_computed, importance_source=m.importance_source,
        confidence=m.confidence, confidence_computed=m.confidence_computed, confidence_provided=m.confidence_provided,
        tags=list(m.tags), version=m.version, superseded_by=_code(db, m.superseded_by_id), supersedes=supersedes,
        consolidated_into=_code(db, m.consolidated_into_id), related=sorted(set(related)), access_count=m.access_count,
        last_accessed_at=m.last_accessed_at, embedding_model=model, is_seed=m.is_seed, created_at=m.created_at, updated_at=m.updated_at,
    )


def memory_detail_out(db: Session, m: Memory) -> MemoryDetailOut:
    base = memory_out(db, m)
    access = db.scalars(select(MemoryAccessLog).where(MemoryAccessLog.memory_id == m.id).order_by(MemoryAccessLog.accessed_at.desc()).limit(50)).all()
    return MemoryDetailOut(
        **base.model_dump(),
        versions=[MemoryVersionOut.model_validate(v) for v in m.versions],
        access_history=[AccessOut.model_validate(a) for a in access],
    )
