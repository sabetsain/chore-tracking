from fastapi import APIRouter, Depends, Request, Response, status

from app.events import UnitOfWork, get_uow
from app.models import Member
from app.schemas import AuthResponse, HouseholdCreate, HouseholdJoin, InviteCodeResponse
from app.security import require_admin, set_session_cookie
from app.services import household_service

router = APIRouter(prefix="/api/v1/households", tags=["households"])


@router.post("", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def create_household(
    data: HouseholdCreate,
    request: Request,
    response: Response,
    uow: UnitOfWork = Depends(get_uow),
):
    auth_response = await household_service.create_household(uow=uow, data=data)
    set_session_cookie(response, request, auth_response.access_token)
    return auth_response


@router.post("/join", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def join_household(
    data: HouseholdJoin,
    request: Request,
    response: Response,
    uow: UnitOfWork = Depends(get_uow),
):
    auth_response = await household_service.join_household(uow=uow, data=data)
    set_session_cookie(response, request, auth_response.access_token)
    return auth_response


@router.patch("/invite-code", response_model=InviteCodeResponse, status_code=status.HTTP_200_OK)
async def regenerate_invite_code(
    current_member: Member = Depends(require_admin),
    uow: UnitOfWork = Depends(get_uow),
):
    return await household_service.regenerate_invite_code(
        uow=uow, household_id=current_member.household_id
    )
