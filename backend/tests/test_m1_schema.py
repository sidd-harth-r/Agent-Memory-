"""Milestone 1: migrations and database model constraints."""
import uuid

import pytest
from alembic import command
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.database import session as dbs
from app.models import (
    LifecycleStatus,
    Memory,
    MemoryEmbedding,
    MemoryScope,
    Project,
    ProjectMember,
    ProjectRole,
    User,
    ValueSource,
)
from tests.conftest import alembic_cfg, unique_email


def _user(db, **kw):
    u = User(email=unique_email(), display_name="Test User", password_hash="x", **kw)
    db.add(u)
    db.flush()
    return u


def _memory(db, owner, **kw):
    base = dict(
        code=f"M-{uuid.uuid4().hex[:6]}", title="A title", content="Some content long enough", content_hash="h" * 64,
        type_code="decision", type_source=ValueSource.provided, scope=MemoryScope.personal, owner_id=owner.id,
        status=LifecycleStatus.active, importance=0.5, importance_computed=0.5, importance_source=ValueSource.computed,
        confidence=0.5, confidence_computed=0.5,
    )
    base.update(kw)
    m = Memory(**base)
    db.add(m)
    return m


def test_all_tables_exist():
    names = set(inspect(dbs.get_engine()).get_table_names())
    expected = {
        "users", "projects", "project_members", "agents", "agent_projects", "memory_types", "memories",
        "memory_embeddings", "memory_versions", "memory_relationships", "memory_conflicts", "memory_feedback",
        "memory_access_log", "memory_consolidations", "system_settings",
    }
    assert expected <= names


def test_pgvector_column_and_hnsw_index():
    with dbs.get_engine().connect() as c:
        dim = c.execute(text("SELECT atttypmod FROM pg_attribute WHERE attrelid='memory_embeddings'::regclass AND attname='embedding'")).scalar()
        idx = c.execute(text("SELECT indexdef FROM pg_indexes WHERE indexname='ix_memory_embeddings_hnsw'")).scalar()
    assert dim == 384
    assert "hnsw" in idx and "vector_cosine_ops" in idx


def test_memory_types_reference_data():
    with dbs.get_engine().connect() as c:
        codes = {r[0] for r in c.execute(text("SELECT code FROM memory_types"))}
    assert codes == {"architecture", "decision", "bug_fix", "procedure", "research", "preference"}


def test_email_is_unique(db):
    email = unique_email()
    db.add(User(email=email, display_name="A", password_hash="x"))
    db.commit()
    db.add(User(email=email, display_name="B", password_hash="x"))
    with pytest.raises(IntegrityError):
        db.commit()


def test_shared_memory_requires_project(db):
    u = _user(db)
    _memory(db, u, scope=MemoryScope.shared, project_id=None)
    with pytest.raises(IntegrityError):
        db.commit()


def test_score_range_constraint(db):
    u = _user(db)
    _memory(db, u, importance=1.4)
    with pytest.raises(IntegrityError):
        db.commit()


def test_memory_code_unique(db):
    u = _user(db)
    _memory(db, u, code="M-9999")
    _memory(db, u, code="M-9999")
    with pytest.raises(IntegrityError):
        db.commit()


def test_project_membership_and_cascade(db):
    owner = _user(db)
    p = Project(name="Test project", owner_id=owner.id)
    db.add(p)
    db.flush()
    db.add(ProjectMember(project_id=p.id, user_id=owner.id, role=ProjectRole.owner))
    db.commit()
    assert db.get(Project, p.id).members[0].role == ProjectRole.owner
    db.delete(p)
    db.commit()
    assert db.query(ProjectMember).count() == 0


def test_embedding_roundtrip_and_cosine(db):
    u = _user(db)
    m = _memory(db, u)
    db.flush()
    vec = [0.0] * 384
    vec[0] = 1.0
    db.add(MemoryEmbedding(memory_id=m.id, embedding=vec, model_name="test", model_revision="t", dimensions=384, content_hash="h" * 64))
    db.commit()
    q = [0.0] * 384
    q[0] = 1.0
    dist = db.execute(text("SELECT embedding <=> CAST(:q AS vector) FROM memory_embeddings"), {"q": str(q)}).scalar()
    assert dist == pytest.approx(0.0)


def test_sequences_exist():
    with dbs.get_engine().connect() as c:
        assert c.execute(text("SELECT nextval('memory_code_seq')")).scalar() >= 1
        assert c.execute(text("SELECT nextval('trace_code_seq')")).scalar() >= 10001


def test_migration_downgrade_and_upgrade_roundtrip():
    cfg = alembic_cfg()
    command.downgrade(cfg, "base")
    assert "memories" not in inspect(dbs.get_engine()).get_table_names()
    command.upgrade(cfg, "head")
    assert "memories" in inspect(dbs.get_engine()).get_table_names()
