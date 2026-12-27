import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from httpx import AsyncClient

from app.schemas import (
    ApplianceOut,
    ApplianceStateLogOut,
    AssignmentStatus,
    ChoreAssignmentOut,
    ChoreCompletionType,
    ChoreLogOut,
    ChoreOut,
    HouseholdOut,
    MemberOut,
    MemberRole,
    MemberStatus,
    PushSubscriptionOut,
)


def _assert_is_utc_iso(value: str) -> None:
    assert isinstance(value, str)
    assert value.endswith("Z") or value.endswith("+00:00"), (
        f"Expected explicit UTC offset in ISO timestamp, got: {value!r}"
    )
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    assert parsed.tzinfo is not None
    assert parsed.utcoffset() == timedelta(0)


def test_all_out_schemas_serialize_naive_datetimes_as_utc():
    naive = datetime(2026, 12, 27, 12, 34, 56)
    uid = uuid.uuid4()

    hh = HouseholdOut(
        id=uid,
        name="UTC House",
        invite_code="ABC123",
        timezone="UTC",
        chore_rotation_active=False,
        created_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(hh["created_at"])

    member = MemberOut(
        id=uid,
        household_id=uid,
        nickname="Alice",
        role=MemberRole.ADMIN,
        status=MemberStatus.AWAY,
        away_until=naive,
        created_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(member["away_until"])
    _assert_is_utc_iso(member["created_at"])

    chore = ChoreOut(
        id=uid,
        household_id=uid,
        title="Vacuum",
        description=None,
        effort_weight=2,
        completion_type=ChoreCompletionType.SINGLE_WEEKLY,
        is_active=True,
        created_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(chore["created_at"])

    assignment = ChoreAssignmentOut(
        id=uid,
        chore_id=uid,
        member_id=uid,
        week_start_date=date(2026, 12, 21),
        status=AssignmentStatus.COMPLETED,
        completed_at=naive,
        completed_by_member_id=uid,
        chore=ChoreOut(
            id=uid,
            household_id=uid,
            title="Vacuum",
            effort_weight=2,
            completion_type=ChoreCompletionType.SINGLE_WEEKLY,
            is_active=True,
            created_at=naive,
        ),
        duty_instances_count=1,
    ).model_dump(mode="json")
    _assert_is_utc_iso(assignment["completed_at"])
    _assert_is_utc_iso(assignment["chore"]["created_at"])

    chore_log = ChoreLogOut(
        id=uid,
        assignment_id=uid,
        actor_member_id=uid,
        log_type="duty_instance",
        note="Done",
        logged_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(chore_log["logged_at"])

    appliance = ApplianceOut(
        id=uid,
        household_id=uid,
        name="Washer",
        type="washer",
        current_state="running",
        state_updated_at=naive,
        timer_enabled=True,
        default_timer_minutes=45,
        timer_duration_minutes=45,
        timer_started_at=naive,
        timer_ends_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(appliance["state_updated_at"])
    _assert_is_utc_iso(appliance["timer_started_at"])
    _assert_is_utc_iso(appliance["timer_ends_at"])

    state_log = ApplianceStateLogOut(
        id=uid,
        appliance_id=uid,
        from_state="empty",
        to_state="running",
        trigger_source="manual",
        actor_member_id=uid,
        created_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(state_log["created_at"])

    push_sub = PushSubscriptionOut(
        id=uid,
        member_id=uid,
        household_id=uid,
        endpoint="https://example.com/push",
        p256dh_key="p256dh",
        auth_key="auth",
        created_at=naive,
    ).model_dump(mode="json")
    _assert_is_utc_iso(push_sub["created_at"])


def test_utc_datetime_converts_aware_non_utc_to_utc():
    cet = timezone(timedelta(hours=1))
    aware_cet = datetime(2026, 12, 27, 13, 34, 56, tzinfo=cet)
    uid = uuid.uuid4()

    hh = HouseholdOut(
        id=uid,
        name="CET House",
        invite_code="XYZ789",
        timezone="Europe/Paris",
        created_at=aware_cet,
    ).model_dump(mode="json")
    _assert_is_utc_iso(hh["created_at"])
    parsed = datetime.fromisoformat(hh["created_at"].replace("Z", "+00:00"))
    assert parsed == datetime(2026, 12, 27, 12, 34, 56, tzinfo=timezone.utc)


@pytest.mark.asyncio
async def test_api_appliance_endpoints_return_utc_iso_timestamps(
    client: AsyncClient, make_household
):
    hh = await make_household(name="API UTC House", nickname="Alice")
    _assert_is_utc_iso(hh["household"]["created_at"])
    _assert_is_utc_iso(hh["member"]["created_at"])

    apps = (await client.get("/api/v1/appliances", headers=hh["headers"])).json()
    washer = next(a for a in apps if a["type"] == "washer")
    _assert_is_utc_iso(washer["state_updated_at"])

    started = await client.post(
        f"/api/v1/appliances/{washer['id']}/state",
        headers=hh["headers"],
        json={"to_state": "running", "timer_duration_minutes": 45},
    )
    assert started.status_code == 200
    body = started.json()
    _assert_is_utc_iso(body["state_updated_at"])
    _assert_is_utc_iso(body["timer_started_at"])
    _assert_is_utc_iso(body["timer_ends_at"])

    history = (
        await client.get(f"/api/v1/appliances/{washer['id']}/history", headers=hh["headers"])
    ).json()
    assert len(history) >= 1
    _assert_is_utc_iso(history[0]["created_at"])
