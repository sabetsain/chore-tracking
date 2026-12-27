import asyncio
import json
import logging
import uuid
from typing import Any, Optional, Sequence
from urllib.parse import urlsplit

from pywebpush import WebPushException, webpush
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.events import PushTarget, UnitOfWork
from app.exceptions import ValidationError
from app.models import Member, PushSubscription
from app.schemas import PushSubscriptionCreate

logger = logging.getLogger(__name__)

DEFAULT_PUSH_TTL_SECONDS = 86400
DEFAULT_PUSH_TIMEOUT_SECONDS = 10.0


def _build_vapid_sub_claim(raw_value: str) -> str:
    cleaned = raw_value.strip()
    if not cleaned:
        raise ValueError("VAPID_CLAIMS_EMAIL must not be empty.")

    lower = cleaned.lower()
    if lower.startswith("mailto:"):
        address = cleaned[len("mailto:") :].strip()
        if not address:
            raise ValueError("VAPID_CLAIMS_EMAIL mailto: claim must include an email address.")
        return f"mailto:{address}"
    if lower.startswith("http://"):
        raise ValueError("VAPID_CLAIMS_EMAIL must use 'mailto:' or 'https://', not 'http://'.")
    if lower.startswith("https://"):
        parsed = urlsplit(cleaned)
        if not parsed.hostname:
            raise ValueError("VAPID_CLAIMS_EMAIL https:// URL must include a hostname.")
        if parsed.path not in ("", "/") or parsed.query or parsed.fragment:
            raise ValueError(
                "VAPID_CLAIMS_EMAIL https:// URL must be origin-only (no path, query, or fragment)."
            )
        if parsed.port is not None:
            raise ValueError("VAPID_CLAIMS_EMAIL https:// URL must not include a port.")
        host = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
        return f"https://{host}"
    return f"mailto:{cleaned}"


def create_appliance_payload(
    appliance_name: str,
    message: Optional[str] = None,
    appliance_id: Optional[uuid.UUID] = None,
    to_state: Optional[str] = None,
) -> dict[str, Any]:
    data: dict[str, Any] = {
        "type": "appliance_state",
        "appliance_name": appliance_name,
    }
    if appliance_id is not None:
        data["appliance_id"] = str(appliance_id)
    if to_state is not None:
        data["to_state"] = to_state
    return {
        "title": f"{appliance_name} Finished",
        "body": message or f"{appliance_name} cycle completed - clean items need emptying.",
        "tag": f"appliance-{appliance_name.lower().replace(' ', '-')}",
        "data": data,
    }


def create_chore_payload(chore_title: str, message: Optional[str] = None) -> dict[str, Any]:
    return {
        "title": "New Chore Assignment",
        "body": message or f"You are assigned to '{chore_title}' this week.",
        "tag": f"chore-{chore_title.lower().replace(' ', '-')}",
        "data": {
            "type": "chore_assignment",
            "chore_title": chore_title,
        },
    }


def create_appliance_timer_payload(
    appliance_name: str,
    message: Optional[str] = None,
    appliance_id: Optional[uuid.UUID] = None,
    to_state: Optional[str] = None,
) -> dict[str, Any]:
    data: dict[str, Any] = {
        "type": "appliance_timer_complete",
        "appliance_name": appliance_name,
    }
    if appliance_id is not None:
        data["appliance_id"] = str(appliance_id)
    if to_state is not None:
        data["to_state"] = to_state
    return {
        "title": f"{appliance_name} Timer Finished",
        "body": message or f"{appliance_name} cycle timer completed - confirmation needed.",
        "tag": f"appliance-timer-{appliance_name.lower().replace(' ', '-')}",
        "data": data,
    }


async def upsert_subscription(
    uow: UnitOfWork,
    current_member: Member,
    data: PushSubscriptionCreate,
) -> PushSubscription:
    p256dh = data.p256dh_key or (data.keys.p256dh if data.keys else None)
    auth = data.auth_key or (data.keys.auth if data.keys else None)

    if not p256dh or not auth:
        raise ValidationError("p256dh and auth encryption keys are required")

    stmt = select(PushSubscription).where(PushSubscription.endpoint == data.endpoint)
    res = await uow.session.execute(stmt)
    subscription = res.scalar_one_or_none()

    if subscription:
        subscription.member_id = current_member.id
        subscription.household_id = current_member.household_id
        subscription.p256dh_key = p256dh
        subscription.auth_key = auth
    else:
        subscription = PushSubscription(
            member_id=current_member.id,
            household_id=current_member.household_id,
            endpoint=data.endpoint,
            p256dh_key=p256dh,
            auth_key=auth,
        )
        uow.session.add(subscription)

    await uow.flush()
    await uow.session.refresh(subscription)
    await uow.commit()
    return subscription


async def delete_subscriptions(
    uow: UnitOfWork,
    member_id: uuid.UUID,
    endpoint: Optional[str] = None,
    delete_all: bool = False,
) -> None:
    cleaned_endpoint = endpoint.strip() if endpoint else None
    if not cleaned_endpoint and not delete_all:
        raise ValidationError(
            "Either an endpoint in the request body or ?all=true is required"
        )

    stmt = delete(PushSubscription).where(PushSubscription.member_id == member_id)
    if cleaned_endpoint:
        stmt = stmt.where(PushSubscription.endpoint == cleaned_endpoint)

    await uow.session.execute(stmt)
    await uow.commit()


async def send_push_to_subscription(
    subscription: PushSubscription,
    payload: dict[str, Any],
) -> tuple[bool, bool]:
    """Send a single Web Push via threadpool. Returns (sent, expired)."""
    vapid_private_key = settings.VAPID_PRIVATE_KEY.strip()
    vapid_public_key = settings.VAPID_PUBLIC_KEY.strip()
    if not vapid_private_key or not vapid_public_key:
        logger.info("VAPID keys not configured; skipping push dispatch.")
        return False, False

    sub_info = {
        "endpoint": subscription.endpoint,
        "keys": {
            "p256dh": subscription.p256dh_key,
            "auth": subscription.auth_key,
        },
    }

    try:
        await asyncio.to_thread(
            webpush,
            subscription_info=sub_info,
            data=json.dumps(payload),
            vapid_private_key=vapid_private_key,
            vapid_claims={"sub": _build_vapid_sub_claim(settings.VAPID_CLAIMS_EMAIL)},
            ttl=DEFAULT_PUSH_TTL_SECONDS,
            timeout=DEFAULT_PUSH_TIMEOUT_SECONDS,
        )
        return True, False
    except WebPushException as e:
        status_code = getattr(e.response, "status_code", None) if e.response is not None else None
        if status_code in (404, 410):
            logger.warning(
                "Push subscription expired (%s). Marking for removal: %s",
                status_code,
                subscription.endpoint,
            )
            return False, True
        logger.error("WebPushException sending notification: %s", e)
        return False, False
    except Exception as e:
        logger.error("Unexpected error sending push notification: %s", e)
        return False, False


async def dispatch_push_targets(
    db: AsyncSession,
    targets: Sequence[PushTarget],
) -> None:
    """Dispatch push targets inside an isolated session and batch-delete expired 404/410 rows once."""
    if not targets:
        return

    expired_ids: set[uuid.UUID] = set()
    for target in targets:
        if target.kind == "appliance_clean" and target.household_id:
            stmt = select(PushSubscription).where(
                PushSubscription.household_id == target.household_id
            )
            payload = create_appliance_payload(
                target.appliance_name or "Appliance",
                message=target.message,
                appliance_id=target.appliance_id,
                to_state=target.to_state,
            )
        elif target.kind == "appliance_timer_complete" and target.household_id:
            stmt = select(PushSubscription).where(
                PushSubscription.household_id == target.household_id
            )
            payload = create_appliance_timer_payload(
                target.appliance_name or "Appliance",
                message=target.message,
                appliance_id=target.appliance_id,
                to_state=target.to_state,
            )
        elif target.kind == "chore_assignment" and target.member_id:
            stmt = select(PushSubscription).where(
                PushSubscription.member_id == target.member_id
            )
            payload = create_chore_payload(
                target.chore_title or "Chore",
                message=target.message,
            )
        else:
            continue

        subscriptions = (await db.execute(stmt)).scalars().all()
        for sub in subscriptions:
            if sub.id in expired_ids:
                continue
            _, expired = await send_push_to_subscription(sub, payload)
            if expired:
                expired_ids.add(sub.id)

    if expired_ids:
        await db.execute(
            delete(PushSubscription).where(PushSubscription.id.in_(expired_ids))
        )
        await db.commit()


async def send_push_notification(
    db: AsyncSession,
    subscription: PushSubscription,
    payload: dict[str, Any],
) -> bool:
    sent, expired = await send_push_to_subscription(subscription, payload)
    if expired:
        try:
            await db.delete(subscription)
            await db.commit()
        except Exception as db_err:
            logger.error("Error removing expired subscription: %s", db_err)
    return sent


async def notify_household_appliance_clean(
    db: AsyncSession,
    household_id: uuid.UUID,
    appliance_name: str,
    message: Optional[str] = None,
    appliance_id: Optional[uuid.UUID] = None,
    to_state: Optional[str] = None,
) -> None:
    await dispatch_push_targets(
        db,
        (
            PushTarget(
                kind="appliance_clean",
                household_id=household_id,
                appliance_id=appliance_id,
                appliance_name=appliance_name,
                to_state=to_state,
                message=message,
            ),
        ),
    )


async def notify_member_chore_assignment(
    db: AsyncSession,
    member_id: uuid.UUID,
    chore_title: str,
    message: Optional[str] = None,
) -> None:
    await dispatch_push_targets(
        db,
        (
            PushTarget(
                kind="chore_assignment",
                member_id=member_id,
                chore_title=chore_title,
                message=message,
            ),
        ),
    )


async def notify_household_appliance_timer_complete(
    db: AsyncSession,
    household_id: uuid.UUID,
    appliance_name: str,
    message: Optional[str] = None,
    appliance_id: Optional[uuid.UUID] = None,
    to_state: Optional[str] = None,
) -> None:
    await dispatch_push_targets(
        db,
        (
            PushTarget(
                kind="appliance_timer_complete",
                household_id=household_id,
                appliance_id=appliance_id,
                appliance_name=appliance_name,
                to_state=to_state,
                message=message,
            ),
        ),
    )
