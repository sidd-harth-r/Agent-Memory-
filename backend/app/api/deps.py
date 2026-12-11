"""FastAPI dependencies: database session, current user, pagination."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Unauthorized
from app.core.security import API_TOKEN_PREFIX, decode_access_token, hash_api_token
from app.database.session import get_db
from app.models import ApiToken, User

bearer = HTTPBearer(auto_error=False)

DB = Annotated[Session, Depends(get_db)]


def _authenticate_pat(db: Session, raw_token: str) -> User | None:
    token_hash = hash_api_token(raw_token)
    pat = db.scalar(select(ApiToken).where(ApiToken.token_hash == token_hash))
    if pat is None or pat.revoked_at is not None:
        return None
    now = datetime.now(timezone.utc)
    if pat.expires_at is not None and pat.expires_at <= now:
        return None
    user = db.get(User, pat.user_id)
    if user is None or not user.is_active:
        return None
    if pat.last_used_at is None or (now - pat.last_used_at).total_seconds() > 60:
        pat.last_used_at = now
        db.commit()
    return user


def get_current_user(db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> User:
    if creds is None or creds.scheme.lower() != "bearer":
        raise Unauthorized("Sign in to use the API.")
    raw_token = creds.credentials
    if raw_token.startswith(API_TOKEN_PREFIX):
        user = _authenticate_pat(db, raw_token)
    else:
        user_id = decode_access_token(raw_token)
        user = db.get(User, user_id) if user_id else None
    if user is None or not user.is_active:
        raise Unauthorized("Your session is invalid or has expired. Sign in again.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


class Paging:
    def __init__(self, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=200)):
        self.page = page
        self.page_size = page_size

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


PagingDep = Annotated[Paging, Depends()]
