"""SQLAlchemy engine/session and the MongoDB handle."""
from __future__ import annotations

from collections.abc import Generator
from functools import lru_cache

from pymongo import MongoClient
from pymongo.database import Database
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None
_mongo_db_name: str = settings.mongo_db


def configure(database_url: str | None = None, mongo_db: str | None = None) -> None:
    """(Re)configure connections. Tests call this with the test database URLs."""
    global _engine, _SessionLocal, _mongo_db_name
    if _engine is not None:
        _engine.dispose()
    _engine = create_engine(
        database_url or settings.database_url,
        pool_pre_ping=True,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_recycle=settings.db_pool_recycle,
        future=True,
    )
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
    if mongo_db:
        _mongo_db_name = mongo_db


def get_engine() -> Engine:
    if _engine is None:
        configure()
    assert _engine is not None
    return _engine


def SessionLocal() -> Session:
    if _SessionLocal is None:
        configure()
    assert _SessionLocal is not None
    return _SessionLocal()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@lru_cache
def _mongo_client() -> MongoClient:
    return MongoClient(settings.mongo_url, serverSelectionTimeoutMS=1500, tz_aware=True)


def get_mongo() -> Database:
    return _mongo_client()[_mongo_db_name]


def close_connections() -> None:
    """Gracefully dispose SQLAlchemy connection pool and close MongoClient on shutdown."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
        _engine = None
        _SessionLocal = None
    if _mongo_client.cache_info().currsize > 0:
        _mongo_client().close()
        _mongo_client.cache_clear()
