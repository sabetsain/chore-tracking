import uuid
from datetime import date, datetime, timezone
from enum import StrEnum
from typing import Annotated, Literal, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)


def _ensure_utc(v: datetime) -> datetime:
    if v.tzinfo is None:
        return v.replace(tzinfo=timezone.utc)
    return v.astimezone(timezone.utc)


UtcDatetime = Annotated[datetime, AfterValidator(_ensure_utc)]


MAX_TIMER_MINUTES = 720
CANONICAL_APPLIANCE_STATES = ("empty", "dirty", "running", "needs_attention", "clean")


class MemberRole(StrEnum):
    ADMIN = "admin"
    MEMBER = "member"


class MemberStatus(StrEnum):
    ACTIVE = "active"
    AWAY = "away"


class ChoreCompletionType(StrEnum):
    SINGLE_WEEKLY = "single_weekly"
    CONTINUOUS_DUTY = "continuous_duty"


class AssignmentStatus(StrEnum):
    PENDING = "pending"
    COMPLETED = "completed"
    SKIPPED = "skipped"
    SWAPPED = "swapped"


def _validate_cycle_steps(steps: list[str], field_label: str) -> list[str]:
    if len(steps) < 2 or len(steps) > 5:
        raise ValueError(f"{field_label} must have between 2 and 5 steps")
    if len(set(steps)) != len(steps):
        raise ValueError(f"{field_label} must not contain duplicate states")
    for step in steps:
        if step not in CANONICAL_APPLIANCE_STATES:
            raise ValueError(
                f"Invalid cycle step '{step}'. Must be one of {CANONICAL_APPLIANCE_STATES}"
            )
    return steps


class HouseholdCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    timezone: str = Field(default="UTC", max_length=50)
    nickname: str = Field(..., min_length=1, max_length=50)
    pin: Optional[str] = Field(default=None, pattern=r"^\d{4}$")

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, KeyError, ValueError):
            raise ValueError(f"Invalid IANA timezone: '{v}'")
        return v


class HouseholdJoin(BaseModel):
    invite_code: str = Field(..., min_length=6, max_length=6)
    nickname: str = Field(..., min_length=1, max_length=50)
    pin: Optional[str] = Field(default=None, pattern=r"^\d{4}$")


class HouseholdOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    invite_code: str
    timezone: str
    chore_rotation_active: bool = False
    created_at: UtcDatetime


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    household_id: uuid.UUID
    nickname: str
    role: MemberRole
    status: MemberStatus
    away_until: Optional[UtcDatetime] = None
    created_at: UtcDatetime


class MemberMeOut(MemberOut):
    household: HouseholdOut


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    member: MemberOut
    household: HouseholdOut


class LoginRequest(BaseModel):
    nickname: str = Field(..., min_length=1, max_length=50)
    pin: Optional[str] = Field(default=None, pattern=r"^\d{4}$")
    household_id: Optional[uuid.UUID] = None
    invite_code: Optional[str] = Field(default=None, min_length=6, max_length=6)


class MemberStatusUpdate(BaseModel):
    status: MemberStatus
    away_until: Optional[datetime] = None


class InviteCodeResponse(BaseModel):
    invite_code: str


class ChoreCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = None
    effort_weight: int = Field(default=1, ge=1, le=5)
    completion_type: ChoreCompletionType = ChoreCompletionType.SINGLE_WEEKLY


class ChoreUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = None
    effort_weight: Optional[int] = Field(default=None, ge=1, le=5)
    completion_type: Optional[ChoreCompletionType] = None
    is_active: Optional[bool] = None


class ChoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    household_id: uuid.UUID
    title: str
    description: Optional[str] = None
    effort_weight: int
    completion_type: ChoreCompletionType
    is_active: bool
    created_at: UtcDatetime


class ChoreAssignmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chore_id: uuid.UUID
    member_id: Optional[uuid.UUID] = None
    week_start_date: date
    status: AssignmentStatus
    completed_at: Optional[UtcDatetime] = None
    completed_by_member_id: Optional[uuid.UUID] = None
    chore: ChoreOut
    member: Optional[MemberOut] = None
    completed_by_member: Optional[MemberOut] = None
    duty_instances_count: int = 0


class ChoreLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    assignment_id: uuid.UUID
    actor_member_id: Optional[uuid.UUID] = None
    log_type: str = "duty_instance"
    note: Optional[str] = None
    logged_at: UtcDatetime
    actor_member: Optional[MemberOut] = None


class ChoreLogCreate(BaseModel):
    note: Optional[str] = None


class ChoreSwapRequest(BaseModel):
    target_assignment_id: uuid.UUID


class ChoreReassignRequest(BaseModel):
    member_id: uuid.UUID


class ApplianceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    type: Optional[str] = "custom"
    icon: Optional[str] = None
    state_step_1: Optional[str] = None
    state_step_2: Optional[str] = None
    state_step_3: Optional[str] = None
    state_step_4: Optional[str] = None
    state_step_5: Optional[str] = None
    cycle_steps: Optional[list[str]] = None
    timer_enabled: bool = False
    default_timer_minutes: Optional[int] = Field(default=None, ge=1, le=MAX_TIMER_MINUTES)

    @model_validator(mode="after")
    def validate_and_populate_steps(self) -> "ApplianceCreate":
        if self.icon and ("type" not in self.model_fields_set or self.type is None):
            self.type = self.icon
        elif self.type is None:
            self.type = "custom"

        if self.cycle_steps is not None:
            steps = _validate_cycle_steps(self.cycle_steps, "cycle_steps")
            self.state_step_1 = steps[0]
            self.state_step_2 = steps[1]
            self.state_step_3 = steps[2] if len(steps) > 2 else None
            self.state_step_4 = steps[3] if len(steps) > 3 else None
            self.state_step_5 = steps[4] if len(steps) > 4 else None
        elif self.state_step_1 is not None or self.state_step_2 is not None:
            steps = [
                s
                for s in (
                    self.state_step_1,
                    self.state_step_2,
                    self.state_step_3,
                    self.state_step_4,
                    self.state_step_5,
                )
                if s is not None
            ]
            _validate_cycle_steps(steps, "Appliance cycle steps")
        else:
            if self.type == "dishwasher":
                self.state_step_1 = "dirty"
                self.state_step_2 = "running"
                self.state_step_3 = "needs_attention"
                self.timer_enabled = True
                if self.default_timer_minutes is None:
                    self.default_timer_minutes = 60
            elif self.type in ("washer", "dryer"):
                self.state_step_1 = "empty"
                self.state_step_2 = "running"
                self.state_step_3 = "needs_attention"
                self.timer_enabled = True
                if self.default_timer_minutes is None:
                    self.default_timer_minutes = 45
            else:
                self.state_step_1 = "empty"
                self.state_step_2 = "running"
                self.state_step_3 = "needs_attention"
        return self


class ApplianceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    type: Optional[str] = None
    icon: Optional[str] = None
    state_step_1: Optional[str] = None
    state_step_2: Optional[str] = None
    state_step_3: Optional[str] = None
    state_step_4: Optional[str] = None
    state_step_5: Optional[str] = None
    cycle_steps: Optional[list[str]] = None
    timer_enabled: Optional[bool] = None
    default_timer_minutes: Optional[int] = Field(default=None, ge=1, le=MAX_TIMER_MINUTES)

    @model_validator(mode="after")
    def validate_and_populate_steps(self) -> "ApplianceUpdate":
        if self.icon and self.type is None:
            self.type = self.icon
        if self.cycle_steps is not None:
            steps = _validate_cycle_steps(self.cycle_steps, "cycle_steps")
            self.state_step_1 = steps[0]
            self.state_step_2 = steps[1]
            self.state_step_3 = steps[2] if len(steps) > 2 else None
            self.state_step_4 = steps[3] if len(steps) > 3 else None
            self.state_step_5 = steps[4] if len(steps) > 4 else None
        elif any(
            s is not None
            for s in (
                self.state_step_1,
                self.state_step_2,
                self.state_step_3,
                self.state_step_4,
                self.state_step_5,
            )
        ):
            steps = [
                s
                for s in (
                    self.state_step_1,
                    self.state_step_2,
                    self.state_step_3,
                    self.state_step_4,
                    self.state_step_5,
                )
                if s is not None
            ]
            _validate_cycle_steps(steps, "Appliance cycle steps")
        return self


class ApplianceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    household_id: uuid.UUID
    name: str
    type: str
    current_state: str
    state_updated_at: UtcDatetime
    updated_by_member_id: Optional[uuid.UUID] = None
    updated_by_member: Optional[MemberOut] = None

    state_step_1: str = "empty"
    state_step_2: str = "running"
    state_step_3: Optional[str] = None
    state_step_4: Optional[str] = None
    state_step_5: Optional[str] = None

    timer_enabled: bool = False
    default_timer_minutes: Optional[int] = None
    timer_duration_minutes: Optional[int] = None
    timer_started_at: Optional[UtcDatetime] = None
    timer_ends_at: Optional[UtcDatetime] = None

    @computed_field
    @property
    def next_state(self) -> str:
        steps = [
            s
            for s in (
                self.state_step_1,
                self.state_step_2,
                self.state_step_3,
                self.state_step_4,
                self.state_step_5,
            )
            if s
        ]
        if not steps:
            return self.current_state
        curr = self.current_state
        if curr == "clean_needs_emptying" and "needs_attention" in steps:
            curr = "needs_attention"
        if curr not in steps:
            return steps[0]
        idx = steps.index(curr)
        return steps[(idx + 1) % len(steps)]

    @computed_field
    @property
    def icon(self) -> str:
        return self.type


class ApplianceStateUpdate(BaseModel):
    to_state: Literal["empty", "dirty", "running", "needs_attention", "clean", "clean_needs_emptying"]
    force: Optional[bool] = False
    timer_duration_minutes: Optional[int] = None


class ApplianceStateLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    appliance_id: uuid.UUID
    from_state: str
    to_state: str
    trigger_source: str
    actor_member_id: Optional[uuid.UUID] = None
    created_at: UtcDatetime
    actor_member: Optional[MemberOut] = None


class PushSubscriptionKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscriptionCreate(BaseModel):
    endpoint: str
    p256dh_key: Optional[str] = None
    auth_key: Optional[str] = None
    keys: Optional[PushSubscriptionKeys] = None


class PushSubscriptionDelete(BaseModel):
    endpoint: Optional[str] = None


class VapidPublicKeyResponse(BaseModel):
    public_key: str


class PushSubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    member_id: uuid.UUID
    household_id: uuid.UUID
    endpoint: str
    p256dh_key: str
    auth_key: str
    created_at: UtcDatetime
