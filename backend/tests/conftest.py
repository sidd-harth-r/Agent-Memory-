"""Test harness: a dedicated PostgreSQL database (migrated with Alembic) and MongoDB database."""
from __future__ import annotations

import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text

from app.config import settings
from app.database import session as dbs

BACKEND = Path(__file__).resolve().parent.parent
TEST_DB_URL = settings.test_database_url or settings.database_url.rsplit("/", 1)[0] + "/agentmemory_test"
assert TEST_DB_URL != settings.database_url, "Refusing to run tests against the development database"


def alembic_cfg() -> Config:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    cfg.attributes["db_url"] = TEST_DB_URL
    return cfg


@pytest.fixture(scope="session", autouse=True)
def _database():
    os.environ["AGENTMEMORY_TESTING"] = "1"
    dbs.configure(TEST_DB_URL, mongo_db=settings.test_mongo_db)
    cfg = alembic_cfg()
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield
    dbs.get_mongo().client.drop_database(settings.test_mongo_db)


TABLES = [
    "memory_access_log", "memory_feedback", "memory_conflicts", "memory_relationships", "memory_consolidations",
    "memory_versions", "memory_embeddings", "memories", "agent_projects", "agents", "project_members", "projects",
    "system_settings", "api_tokens", "users",
]


@pytest.fixture(autouse=True)
def _clean():
    """Every test starts from empty tables (reference data in memory_types is kept)."""
    eng = dbs.get_engine()
    with eng.begin() as c:
        c.execute(text("TRUNCATE " + ", ".join(TABLES) + " RESTART IDENTITY CASCADE"))
        c.execute(text("ALTER SEQUENCE memory_code_seq RESTART WITH 1"))
        c.execute(text("ALTER SEQUENCE trace_code_seq RESTART WITH 10001"))
    m = dbs.get_mongo()
    for coll in ("retrieval_traces", "memory_events"):
        m[coll].delete_many({})
    yield


@pytest.fixture
def db():
    s = dbs.SessionLocal()
    try:
        yield s
    finally:
        s.close()


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.dev"


# ─── API helpers ──────────────────────────────────────────────────────────────
API = "/api/v1"


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app()) as c:
        yield c


def register(client, name: str = "Dev User", password: str = "correct-horse-1") -> dict:
    r = client.post(f"{API}/auth/register", json={"email": unique_email(name.split()[0].lower()), "password": password, "displayName": name})
    assert r.status_code == 201, r.text
    body = r.json()
    return {"id": body["user"]["id"], "email": body["user"]["email"], "headers": {"Authorization": f"Bearer {body['accessToken']}"}}
