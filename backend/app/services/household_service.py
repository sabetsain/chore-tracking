from collections import deque
import time
import uuid
from typing import Optional
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Household, Member
from app.schemas import (
    AuthResponse, HouseholdCreate, HouseholdJoin, InviteCodeResponse,
    MemberMeOut, MemberOut, MemberStatusUpdate, LoginRequest,
)
from app.security import create_access_token, generate_invite_code, get_pin_hash, verify_pin
from app.services import appliance_service
from app.websocket import ws_manager

LOGIN_RATE_LIMIT_WINDOW_SECONDS = 60
LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 5
_login_failures: dict[tuple[str, str, str], deque[float]] = {}


def reset_login_rate_limiter() -> None:
    _login_failures.clear()


def _prune_attempts(key: tuple[str, str, str], now: float) -> deque[float]:
    bucket = _login_failures.setdefault(key, deque())
    cutoff = now - LOGIN_RATE_LIMIT_WINDOW_SECONDS
    while bucket and bucket[0] <= cutoff:
        bucket.popleft()
    if not bucket:
        _login_failures.pop(key, None)
        return deque()
    return bucket


def _check_login_rate_limit(key: tuple[str, str, str], now: float) -> None:
    bucket = _prune_attempts(key, now)
    if len(bucket) >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS:
        retry_after = max(1, int(LOGIN_RATE_LIMIT_WINDOW_SECONDS - (now - bucket[0])))
        raise RateLimitExceededError(
            "Too many failed login attempts. Please try again later.",
            retry_after=retry_after,
        )


def _record_login_failure(key: tuple[str, str, str], now: float) -> None:
    bucket = _login_failures.setdefault(key, deque())
    cutoff = now - LOGIN_RATE_LIMIT_WINDOW_SECONDS
    while bucket and bucket[0] <= cutoff:
        bucket.popleft()
    bucket.append(now)


class HouseholdNotFoundError(Exception):
    pass


class MemberNotFoundError(Exception):
    pass


class MemberValidationError(Exception):
    pass


class NicknameConflictError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


class RateLimitExceededError(Exception):
    def __init__(self, message: str, retry_after: int = LOGIN_RATE_LIMIT_WINDOW_SECONDS):
        super().__init__(message)
        self.retry_after = retry_after


class InviteCodeGenerationError(Exception):
    pass


async def _generate_unique_invite_code(
    db: AsyncSession,
    exclude: Optional[str] = None,
    max_attempts: int = 10,
) -> str:
    for _ in range(max_attempts):
        code = generate_invite_code()
        if exclude and code == exclude:
            continue
        existing = await db.execute(select(Household).where(Household.invite_code == code))
        if not existing.scalar_one_or_none():
            return code
    raise InviteCodeGenerationError("Failed to generate unique invite code")


async def create_household(
    db: AsyncSession,
    data: HouseholdCreate,
) -> AuthResponse:
    pin_hash = await get_pin_hash(data.pin) if data.pin else None

    household: Optional[Household] = None
    for _ in range(5):
        invite_code = await _generate_unique_invite_code(db)
        candidate = Household(
            name=data.name,
            timezone=data.timezone,
            invite_code=invite_code,
        )
        try:
            async with db.begin_nested():
                db.add(candidate)
                await db.flush()
            household = candidate
            break
        except IntegrityError:
            continue

    if not household:
        raise InviteCodeGenerationError("Failed to generate unique invite code")

    member = Member(
        household_id=household.id,
        nickname=data.nickname,
        pin_hash=pin_hash,
        role="admin",
        status="active",
    )
    db.add(member)
    await db.flush()

    await appliance_service.seed_default_appliances(db, household.id)
    await db.commit()
    await db.refresh(household)
    await db.refresh(member)

    access_token = create_access_token(
        data={
            "sub": str(member.id),
            "household_id": str(household.id),
            "role": member.role,
        }
    )

    return AuthResponse(
        access_token=access_token,
        token_type="bearer",
        member=member,
        household=household,
    )


async def join_household(
    db: AsyncSession,
    data: HouseholdJoin,
) -> AuthResponse:
    code = data.invite_code.strip().upper()
    hh_stmt = select(Household).where(Household.invite_code == code)
    res = await db.execute(hh_stmt)
    household = res.scalar_one_or_none()

    if not household:
        raise HouseholdNotFoundError("Household not found with provided invite code")

    nickname = data.nickname.strip()
    dup_stmt = select(Member).where(
        Member.household_id == household.id,
        Member.nickname == nickname,
    )
    dup_res = await db.execute(dup_stmt)
    if dup_res.scalar_one_or_none():
        raise NicknameConflictError("Nickname is already in use in this household")

    pin_hash = await get_pin_hash(data.pin) if data.pin else None

    member = Member(
        household_id=household.id,
        nickname=nickname,
        pin_hash=pin_hash,
        role="member",
        status="active",
    )
    db.add(member)
    await db.commit()
    await db.refresh(member)

    access_token = create_access_token(
        data={
            "sub": str(member.id),
            "household_id": str(household.id),
            "role": member.role,
        }
    )

    return AuthResponse(
        access_token=access_token,
        token_type="bearer",
        member=member,
        household=household,
    )


async def regenerate_invite_code(
    db: AsyncSession,
    household_id: uuid.UUID,
) -> InviteCodeResponse:
    hh_stmt = select(Household).where(Household.id == household_id)
    res = await db.execute(hh_stmt)
    household = res.scalar_one_or_none()
    if not household:
        raise HouseholdNotFoundError("Household not found")

    old_code = household.invite_code
    new_invite_code: Optional[str] = None
    for _ in range(5):
        candidate_code = await _generate_unique_invite_code(db, exclude=old_code)
        try:
            async with db.begin_nested():
                household.invite_code = candidate_code
                await db.flush()
            new_invite_code = candidate_code
            break
        except IntegrityError:
            household.invite_code = old_code
            continue

    if not new_invite_code:
        raise InviteCodeGenerationError("Failed to generate new invite code")

    await db.commit()
    await ws_manager.broadcast(
        household_id=household_id,
        event="INVITE_CODE_REGENERATED",
        data={"household_id": str(household_id), "invite_code": new_invite_code},
    )
    return InviteCodeResponse(invite_code=new_invite_code)


async def list_members(
    db: AsyncSession,
    household_id: uuid.UUID,
) -> list[Member]:
    stmt = (
        select(Member)
        .where(Member.household_id == household_id)
        .order_by(Member.created_at.asc(), Member.id.asc())
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def login_member(
    db: AsyncSession,
    data: LoginRequest,
    client_ip: str = "unknown",
) -> AuthResponse:
    if not data.household_id and not data.invite_code:
        raise ValueError("Either household_id or invite_code must be provided")

    nickname = data.nickname.strip()
    household_key = str(data.household_id) if data.household_id else data.invite_code.strip().upper()
    rate_key = (household_key, nickname.lower(), client_ip)
    now = time.monotonic()
    _check_login_rate_limit(rate_key, now)

    if data.household_id:
        hh_stmt = select(Household).where(Household.id == data.household_id)
    else:
        hh_stmt = select(Household).where(Household.invite_code == household_key)

    res = await db.execute(hh_stmt)
    household = res.scalar_one_or_none()
    if not household:
        _record_login_failure(rate_key, now)
        raise InvalidCredentialsError("Invalid credentials")

    member_stmt = select(Member).where(
        Member.household_id == household.id,
        Member.nickname == nickname,
    )
    m_res = await db.execute(member_stmt)
    member = m_res.scalar_one_or_none()
    if not member:
        _record_login_failure(rate_key, now)
        raise InvalidCredentialsError("Invalid credentials")

    if member.pin_hash:
        if not data.pin or not await verify_pin(data.pin, member.pin_hash):
            _record_login_failure(rate_key, now)
            raise InvalidCredentialsError("Invalid credentials")

    _login_failures.pop(rate_key, None)

    access_token = create_access_token(
        data={
            "sub": str(member.id),
            "household_id": str(household.id),
            "role": member.role,
        }
    )

    return AuthResponse(
        access_token=access_token,
        token_type="bearer",
        member=member,
        household=household,
    )


async def get_me(
    db: AsyncSession,
    current_member: Member,
) -> MemberMeOut:
    hh_stmt = select(Household).where(Household.id == current_member.household_id)
    res = await db.execute(hh_stmt)
    household = res.scalar_one_or_none()
    if not household:
        raise HouseholdNotFoundError("Household not found")

    return MemberMeOut(
        id=current_member.id,
        household_id=current_member.household_id,
        nickname=current_member.nickname,
        role=current_member.role,
        status=current_member.status,
        away_until=current_member.away_until,
        created_at=current_member.created_at,
        household=household,
    )


async def update_member_status(
    db: AsyncSession,
    current_member: Member,
    data: MemberStatusUpdate,
) -> Member:
    current_member.status = data.status
    if data.status == "away":
        current_member.away_until = data.away_until
    else:
        current_member.away_until = None

    await db.commit()
    await db.refresh(current_member)
    await ws_manager.broadcast(
        household_id=current_member.household_id,
        event="MEMBER_STATUS_CHANGED",
        data=MemberOut.model_validate(current_member).model_dump(mode="json"),
    )
    return current_member


async def delete_member(
    db: AsyncSession,
    household_id: uuid.UUID,
    member_id: uuid.UUID,
    actor_member_id: Optional[uuid.UUID] = None,
) -> None:
    if actor_member_id is not None and member_id == actor_member_id:
        raise MemberValidationError("You cannot delete your own account")

    stmt = select(Member).where(
        Member.id == member_id,
        Member.household_id == household_id,
    )
    res = await db.execute(stmt)
    member_to_delete = res.scalar_one_or_none()
    if not member_to_delete:
        raise MemberNotFoundError("Member not found in this household")

    if member_to_delete.role == "admin":
        admin_count_stmt = select(func.count(Member.id)).where(
            Member.household_id == household_id,
            Member.role == "admin",
        )
        admin_count = (await db.execute(admin_count_stmt)).scalar_one()
        if admin_count <= 1:
            raise MemberValidationError("Cannot delete the last admin of the household")

    await db.delete(member_to_delete)
    await db.commit()
    await ws_manager.broadcast(
        household_id=household_id,
        event="MEMBER_STATUS_CHANGED",
        data={"action": "deleted", "member_id": str(member_id)},
    )
