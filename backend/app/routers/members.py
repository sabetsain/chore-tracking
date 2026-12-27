import uuid
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.events import UnitOfWork, get_uow
from app.models import Member
from app.schemas import MemberMeOut, MemberOut, MemberStatusUpdate
from app.config import settings
from app.security import (
    create_access_token,
    get_current_member,
    require_admin,
    set_session_cookie,
    should_refresh_token,
)
from app.services import household_service

router = APIRouter(prefix="/api/v1/members", tags=["members"])


@router.get("", response_model=list[MemberOut], status_code=status.HTTP_200_OK)
async def list_members(
    current_member: Member = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    return await household_service.list_members(db=db, household_id=current_member.household_id)


@router.get("/me", response_model=MemberMeOut, status_code=status.HTTP_200_OK)
async def get_me(
    request: Request,
    response: Response,
    current_member: Member = Depends(get_current_member),
):
    payload = getattr(request.state, "auth_token_payload", {})
    auth_source = getattr(request.state, "auth_source", None)
    has_cookie = settings.SESSION_COOKIE_NAME in request.cookies

    if (auth_source == "cookie" and should_refresh_token(payload)) or (
        auth_source == "header" and not has_cookie
    ):
        fresh_token = create_access_token(
            data={
                "sub": str(current_member.id),
                "household_id": str(current_member.household_id),
                "role": current_member.role,
            }
        )
        set_session_cookie(response, request, fresh_token)

    return await household_service.get_me(current_member=current_member)


@router.patch("/me/status", response_model=MemberOut, status_code=status.HTTP_200_OK)
async def update_my_status(
    data: MemberStatusUpdate,
    current_member: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await household_service.update_member_status(
        uow=uow, current_member=current_member, data=data
    )


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_member(
    member_id: uuid.UUID,
    current_member: Member = Depends(require_admin),
    uow: UnitOfWork = Depends(get_uow),
):
    await household_service.delete_member(
        uow=uow,
        household_id=current_member.household_id,
        member_id=member_id,
        actor_member_id=current_member.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
