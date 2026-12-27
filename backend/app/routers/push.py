from typing import Optional
from fastapi import APIRouter, Depends, Response, status

from app.config import settings
from app.events import UnitOfWork, get_uow
from app.exceptions import PushNotConfiguredError
from app.models import Member
from app.schemas import (
    PushSubscriptionCreate,
    PushSubscriptionDelete,
    PushSubscriptionOut,
    VapidPublicKeyResponse,
)
from app.security import get_current_member
from app.services import push_service

router = APIRouter(prefix="/api/v1/push", tags=["push"])


@router.get("/vapid-public-key", response_model=VapidPublicKeyResponse, status_code=status.HTTP_200_OK)
async def get_vapid_public_key():
    public_key = settings.VAPID_PUBLIC_KEY.strip()
    private_key = settings.VAPID_PRIVATE_KEY.strip()
    if not public_key or not private_key:
        raise PushNotConfiguredError(
            "Web Push is not configured on this server (missing VAPID keys)."
        )
    return VapidPublicKeyResponse(public_key=public_key)


@router.post("/subscribe", response_model=PushSubscriptionOut, status_code=status.HTTP_201_CREATED)
async def subscribe(
    data: PushSubscriptionCreate,
    current_member: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await push_service.upsert_subscription(
        uow=uow,
        current_member=current_member,
        data=data,
    )


@router.delete("/unsubscribe", status_code=status.HTTP_204_NO_CONTENT)
async def unsubscribe(
    data: Optional[PushSubscriptionDelete] = None,
    all: bool = False,
    current_member: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    await push_service.delete_subscriptions(
        uow=uow,
        member_id=current_member.id,
        endpoint=data.endpoint if data else None,
        delete_all=all,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
