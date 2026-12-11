"""Password hashing (bcrypt), JWT access tokens, and revocable Personal Access Tokens (PATs)."""
from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.config import settings

API_TOKEN_PREFIX = "am_pat_"


def hash_password(password: str) -> str:
    # bcrypt only uses the first 72 bytes; reject rather than silently truncate at the schema level (max 128 chars)
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], password_hash.encode("ascii"))
    except ValueError:
        return False


def create_access_token(user_id: uuid.UUID) -> tuple[str, int]:
    expires = timedelta(minutes=settings.jwt_expires_minutes)
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "iat": now, "exp": now + expires, "typ": "access"}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm), int(expires.total_seconds())


def decode_access_token(token: str) -> uuid.UUID | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("typ") != "access":
            return None
        return uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def generate_api_token() -> tuple[str, str, str]:
    """Return (plaintext_token, display_prefix, sha256_hex_hash)."""
    raw = f"{API_TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    return raw, raw[:14], hash_api_token(raw)


def hash_api_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
