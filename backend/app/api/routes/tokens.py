"""Revocable Personal Access Tokens (PATs) for remote IDE agents and CLI clients."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Response, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.errors import NotFound
from app.core.security import generate_api_token
from app.models import ApiToken
from app.schemas.api import ApiTokenCreate, ApiTokenCreatedOut, ApiTokenOut

router = APIRouter(prefix="/tokens", tags=["tokens"])


def _token_out(t: ApiToken) -> ApiTokenOut:
    return ApiTokenOut(
        id=t.id,
        name=t.name,
        token_prefix=t.token_prefix,
        expires_at=t.expires_at,
        last_used_at=t.last_used_at,
        revoked_at=t.revoked_at,
        created_at=t.created_at,
    )


@router.get("", response_model=list[ApiTokenOut])
def list_tokens(user: CurrentUser, db: DB):
    rows = db.scalars(
        select(ApiToken).where(ApiToken.user_id == user.id).order_by(ApiToken.created_at.desc())
    ).all()
    return [_token_out(r) for r in rows]


@router.post("", response_model=ApiTokenCreatedOut, status_code=status.HTTP_201_CREATED)
def create_token(body: ApiTokenCreate, user: CurrentUser, db: DB):
    raw, prefix, token_hash = generate_api_token()
    expires_at = (
        datetime.now(timezone.utc) + timedelta(days=body.expires_days)
        if body.expires_days is not None
        else None
    )
    t = ApiToken(
        user_id=user.id,
        name=body.name.strip(),
        token_prefix=prefix,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return ApiTokenCreatedOut(
        id=t.id,
        name=t.name,
        token_prefix=t.token_prefix,
        expires_at=t.expires_at,
        last_used_at=t.last_used_at,
        revoked_at=t.revoked_at,
        created_at=t.created_at,
        token=raw,
    )


@router.delete("/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_token(token_id: uuid.UUID, user: CurrentUser, db: DB):
    t = db.scalar(select(ApiToken).where(ApiToken.id == token_id, ApiToken.user_id == user.id))
    if t is None:
        raise NotFound("API token not found.")
    if t.revoked_at is None:
        t.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
