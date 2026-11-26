from fastapi import APIRouter, status
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.core.errors import Conflict, Unauthorized
from app.core.security import create_access_token, hash_password, verify_password
from app.models import User
from app.schemas.api import LoginRequest, RegisterRequest, TokenOut, UserOut
from app.services.serializers import user_out

router = APIRouter(prefix="/auth", tags=["auth"])


def _token(u: User) -> TokenOut:
    token, expires = create_access_token(u.id)
    return TokenOut(access_token=token, expires_in=expires, user=user_out(u))


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: DB):
    email = body.email.lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise Conflict("An account with this email already exists.")
    u = User(email=email, display_name=body.display_name.strip(), role_title=body.role_title, password_hash=hash_password(body.password))
    db.add(u)
    db.commit()
    return _token(u)


@router.post("/login", response_model=TokenOut)
def login(body: LoginRequest, db: DB):
    u = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    if u is None or not u.is_active or not verify_password(body.password, u.password_hash):
        raise Unauthorized("Email or password is incorrect.")
    return _token(u)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user_out(user)
