import uuid
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.events import UnitOfWork, get_uow
from app.models import Member
from app.schemas import (
    ApplianceCreate,
    ApplianceOut,
    ApplianceStateLogOut,
    ApplianceStateUpdate,
    ApplianceUpdate,
)
from app.security import get_current_member
from app.services import appliance_service

router = APIRouter(prefix="/api/v1/appliances", tags=["appliances"])


@router.get("", response_model=list[ApplianceOut])
async def list_appliances(
    m: Member = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    return await appliance_service.list_appliances(db=db, household_id=m.household_id)


@router.post("", response_model=ApplianceOut, status_code=status.HTTP_201_CREATED)
async def create_appliance(
    data: ApplianceCreate,
    m: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await appliance_service.create_appliance(
        uow=uow, household_id=m.household_id, member_id=m.id, data=data
    )


@router.get("/{appliance_id}", response_model=ApplianceOut)
async def get_appliance(
    appliance_id: uuid.UUID,
    m: Member = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    return await appliance_service.get_appliance(
        db=db, household_id=m.household_id, appliance_id=appliance_id
    )


@router.post("/{appliance_id}/state", response_model=ApplianceOut)
async def update_appliance_state(
    appliance_id: uuid.UUID,
    data: ApplianceStateUpdate,
    m: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await appliance_service.transition_appliance_state(
        uow=uow,
        household_id=m.household_id,
        member_id=m.id,
        appliance_id=appliance_id,
        to_state=data.to_state,
        force=bool(data.force),
        timer_minutes=data.timer_duration_minutes,
    )


@router.post("/{appliance_id}/reset", response_model=ApplianceOut)
async def reset_appliance(
    appliance_id: uuid.UUID,
    m: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await appliance_service.reset_appliance(
        uow=uow, household_id=m.household_id, member_id=m.id, appliance_id=appliance_id
    )


@router.put("/{appliance_id}", response_model=ApplianceOut)
async def update_appliance(
    appliance_id: uuid.UUID,
    data: ApplianceUpdate,
    m: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    return await appliance_service.update_appliance(
        uow=uow,
        household_id=m.household_id,
        member_id=m.id,
        appliance_id=appliance_id,
        data=data,
    )


@router.delete("/{appliance_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_appliance(
    appliance_id: uuid.UUID,
    m: Member = Depends(get_current_member),
    uow: UnitOfWork = Depends(get_uow),
):
    await appliance_service.delete_appliance(
        uow=uow, household_id=m.household_id, appliance_id=appliance_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{appliance_id}/history", response_model=list[ApplianceStateLogOut])
async def get_appliance_history(
    appliance_id: uuid.UUID,
    m: Member = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    return await appliance_service.get_appliance_history(
        db=db, household_id=m.household_id, appliance_id=appliance_id
    )
