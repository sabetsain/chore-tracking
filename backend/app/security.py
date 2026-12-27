import asyncio
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
import uuid

import bcrypt
from fastapi import Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.database import get_db
from app.exceptions import ForbiddenError, UnauthorizedError
from app.models import Member

security_scheme = HTTPBearer(auto_error=False)


def _verify_pin_sync(plain_pin: str, hashed_pin: str) -> bool:
    try:
        return bcrypt.checkpw(plain_pin.encode("utf-8"), hashed_pin.encode("utf-8"))
    except Exception:
        return False


def _get_pin_hash_sync(pin: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pin.encode("utf-8"), salt).decode("utf-8")


async def verify_pin(plain_pin: str, hashed_pin: str) -> bool:
    return await asyncio.to_thread(_verify_pin_sync, plain_pin, hashed_pin)


async def get_pin_hash(pin: str) -> str:
    return await asyncio.to_thread(_get_pin_hash_sync, pin)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(days=settings.ACCESS_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except JWTError:
        raise UnauthorizedError("Could not validate credentials")


def is_secure_request(request: Request) -> bool:
    if settings.SESSION_COOKIE_SECURE is not None:
        return settings.SESSION_COOKIE_SECURE
    forwarded_proto = request.headers.get("x-forwarded-proto", "")
    if forwarded_proto:
        first_proto = forwarded_proto.split(",")[0].strip().lower()
        return first_proto == "https"
    return request.url.scheme == "https"


def set_session_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=is_secure_request(request),
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_DAYS * 86400,
        path=settings.SESSION_COOKIE_PATH,
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=settings.SESSION_COOKIE_NAME,
        httponly=True,
        secure=is_secure_request(request),
        samesite=settings.SESSION_COOKIE_SAMESITE,
        path=settings.SESSION_COOKIE_PATH,
    )


def should_refresh_token(payload: dict) -> bool:
    exp = payload.get("exp")
    if exp is None:
        return True
    try:
        remaining = datetime.fromtimestamp(float(exp), tz=timezone.utc) - datetime.now(timezone.utc)
    except (TypeError, ValueError, OSError):
        return True
    refresh_threshold = timedelta(days=settings.ACCESS_TOKEN_EXPIRE_DAYS) / 2
    return remaining < refresh_threshold


def generate_invite_code(length: int = 6) -> str:
    # 6-char uppercase alphanumeric without confusing chars (0, O, 1, I)
    alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    return "".join(secrets.choice(alphabet) for _ in range(length))


async def get_current_member(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
) -> Member:
    if credentials and credentials.credentials:
        token = credentials.credentials
        auth_source = "header"
    else:
        cookie_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
        if not cookie_token:
            raise UnauthorizedError("Authentication credentials required")
        token = cookie_token
        auth_source = "cookie"

    payload = decode_access_token(token)
    member_id_str: Optional[str] = payload.get("sub")
    if not member_id_str:
        raise UnauthorizedError("Invalid token payload")
    try:
        member_id = uuid.UUID(member_id_str)
    except ValueError:
        raise UnauthorizedError("Invalid member ID in token")

    stmt = (
        select(Member)
        .options(selectinload(Member.household))
        .where(Member.id == member_id)
    )
    result = await db.execute(stmt)
    member = result.scalar_one_or_none()
    if not member:
        raise UnauthorizedError("Member not found")

    token_household_id: Optional[str] = payload.get("household_id")
    if not token_household_id or token_household_id != str(member.household_id):
        raise UnauthorizedError("Token household mismatch")

    request.state.auth_token_payload = payload
    request.state.auth_source = auth_source
    return member


async def require_admin(
    current_member: Member = Depends(get_current_member),
) -> Member:
    if current_member.role != "admin":
        raise ForbiddenError("Admin privileges required")
    return current_member
