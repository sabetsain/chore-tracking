import uuid
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.events import UnitOfWork, get_uow
from app.models import Member
from app.schemas import MemberMeOut, MemberOut, MemberStatusUpdate
from app.security import get_current_member, require_admin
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
    current_member: Member = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    return await household_service.get_me(db=db, current_member=current_member)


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
