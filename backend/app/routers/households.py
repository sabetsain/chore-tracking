from fastapi import APIRouter, Depends, status

from app.events import UnitOfWork, get_uow
from app.models import Member
from app.schemas import AuthResponse, HouseholdCreate, HouseholdJoin, InviteCodeResponse
from app.security import require_admin
from app.services import household_service

router = APIRouter(prefix="/api/v1/households", tags=["households"])


@router.post("", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def create_household(data: HouseholdCreate, uow: UnitOfWork = Depends(get_uow)):
    return await household_service.create_household(uow=uow, data=data)


@router.post("/join", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def join_household(data: HouseholdJoin, uow: UnitOfWork = Depends(get_uow)):
    return await household_service.join_household(uow=uow, data=data)


@router.patch("/invite-code", response_model=InviteCodeResponse, status_code=status.HTTP_200_OK)
async def regenerate_invite_code(
    current_member: Member = Depends(require_admin),
    uow: UnitOfWork = Depends(get_uow),
):
    return await household_service.regenerate_invite_code(
        uow=uow, household_id=current_member.household_id
    )
