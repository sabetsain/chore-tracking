import uuid
from datetime import datetime, timezone, timedelta
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Household, Member


@pytest.mark.asyncio
async def test_update_member_status_to_away(client: AsyncClient, db_session: AsyncSession):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Away Test House", "nickname": "Sam"},
    )
    token = create_res.json()["access_token"]
    member_id = uuid.UUID(create_res.json()["member"]["id"])

    away_time = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    status_res = await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {token}"},
        json={"status": "away", "away_until": away_time},
    )
    assert status_res.status_code == 200
    data = status_res.json()
    assert data["status"] == "away"
    assert data["away_until"] is not None

    # Check DB
    m = await db_session.get(Member, member_id)
    assert m.status == "away"
    assert m.away_until is not None


@pytest.mark.asyncio
async def test_update_member_status_back_to_active(client: AsyncClient, db_session: AsyncSession):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Active Test House", "nickname": "Sam"},
    )
    token = create_res.json()["access_token"]
    member_id = uuid.UUID(create_res.json()["member"]["id"])

    # First set away
    await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {token}"},
        json={"status": "away"},
    )

    # Now set active
    status_res = await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {token}"},
        json={"status": "active"},
    )
    assert status_res.status_code == 200
    data = status_res.json()
    assert data["status"] == "active"
    assert data["away_until"] is None

    m = await db_session.get(Member, member_id)
    assert m.status == "active"
    assert m.away_until is None


@pytest.mark.asyncio
async def test_update_member_status_invalid(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Invalid Status House", "nickname": "Sam"},
    )
    token = create_res.json()["access_token"]

    status_res = await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {token}"},
        json={"status": "vacation"},
    )
    assert status_res.status_code == 422


@pytest.mark.asyncio
async def test_regenerate_invite_code_as_admin(client: AsyncClient, db_session: AsyncSession):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Invite Regen House", "nickname": "AdminUser"},
    )
    token = create_res.json()["access_token"]
    hh_id = uuid.UUID(create_res.json()["household"]["id"])
    old_code = create_res.json()["household"]["invite_code"]

    regen_res = await client.patch(
        "/api/v1/households/invite-code",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert regen_res.status_code == 200
    new_code = regen_res.json()["invite_code"]
    assert len(new_code) == 6
    assert new_code != old_code

    # Verify old code fails to join
    old_join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": old_code, "nickname": "NewPerson1"},
    )
    assert old_join_res.status_code == 404

    # Verify new code succeeds
    new_join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": new_code, "nickname": "NewPerson2"},
    )
    assert new_join_res.status_code in (200, 201)


@pytest.mark.asyncio
async def test_regenerate_invite_code_as_member_forbidden(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Forbidden Invite House", "nickname": "AdminUser"},
    )
    invite_code = create_res.json()["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "RegularMember"},
    )
    member_token = join_res.json()["access_token"]

    regen_res = await client.patch(
        "/api/v1/households/invite-code",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert regen_res.status_code == 403
    assert "admin" in regen_res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_delete_member_as_admin_success(client: AsyncClient, db_session: AsyncSession):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Kick Member House", "nickname": "AdminBoss"},
    )
    admin_token = create_res.json()["access_token"]
    invite_code = create_res.json()["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "BadRoommate"},
    )
    roommate_id = uuid.UUID(join_res.json()["member"]["id"])

    del_res = await client.delete(
        f"/api/v1/members/{roommate_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code in (200, 204)

    # Ensure roommate is no longer in DB
    m = await db_session.get(Member, roommate_id)
    assert m is None


@pytest.mark.asyncio
async def test_delete_member_as_member_forbidden(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Member Kick House", "nickname": "AdminBoss"},
    )
    admin_id = create_res.json()["member"]["id"]
    invite_code = create_res.json()["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Roommate"},
    )
    roommate_token = join_res.json()["access_token"]

    del_res = await client.delete(
        f"/api/v1/members/{admin_id}",
        headers={"Authorization": f"Bearer {roommate_token}"},
    )
    assert del_res.status_code == 403


@pytest.mark.asyncio
async def test_delete_nonexistent_member_returns_404(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "404 Member House", "nickname": "AdminBoss"},
    )
    admin_token = create_res.json()["access_token"]
    fake_id = uuid.uuid4()

    del_res = await client.delete(
        f"/api/v1/members/{fake_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code == 404


@pytest.mark.asyncio
async def test_delete_member_cross_household_returns_404(client: AsyncClient):
    # Household 1
    create_res1 = await client.post(
        "/api/v1/households",
        json={"name": "House 1", "nickname": "Admin1"},
    )
    admin1_token = create_res1.json()["access_token"]

    # Household 2
    create_res2 = await client.post(
        "/api/v1/households",
        json={"name": "House 2", "nickname": "Admin2"},
    )
    invite_code2 = create_res2.json()["household"]["invite_code"]

    join_res2 = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code2, "nickname": "Roommate2"},
    )
    roommate2_id = join_res2.json()["member"]["id"]

    # Admin 1 attempts to delete Roommate 2
    del_res = await client.delete(
        f"/api/v1/members/{roommate2_id}",
        headers={"Authorization": f"Bearer {admin1_token}"},
    )
    assert del_res.status_code == 404


@pytest.mark.asyncio
async def test_delete_member_preserves_assignments_and_chore_logs(
    client: AsyncClient, db_session: AsyncSession
):
    from app.models import Chore, ChoreAssignment, ChoreLog
    from datetime import date

    create_res = await client.post(
        "/api/v1/households",
        json={"name": "History Preserve House", "nickname": "AdminBoss"},
    )
    admin_token = create_res.json()["access_token"]
    hh_id = uuid.UUID(create_res.json()["household"]["id"])
    invite_code = create_res.json()["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "DepartingMember"},
    )
    departing_id = uuid.UUID(join_res.json()["member"]["id"])

    chore = Chore(
        household_id=hh_id,
        title="Take out trash",
        effort_weight=2,
        completion_type="continuous_duty",
    )
    db_session.add(chore)
    await db_session.flush()

    assignment = ChoreAssignment(
        chore_id=chore.id,
        member_id=departing_id,
        week_start_date=date(2026, 12, 20),
        status="pending",
    )
    db_session.add(assignment)
    await db_session.flush()

    log = ChoreLog(
        assignment_id=assignment.id,
        actor_member_id=departing_id,
        note="Emptied kitchen bin",
    )
    db_session.add(log)
    await db_session.commit()

    # Eagerly load departing member's relationships in session to verify passive_deletes=True
    from sqlalchemy.orm import selectinload

    departing_member = (
        await db_session.execute(
            select(Member)
            .options(
                selectinload(Member.chore_assignments),
                selectinload(Member.chore_logs),
            )
            .where(Member.id == departing_id)
        )
    ).scalar_one()
    assert len(departing_member.chore_assignments) == 1
    assert len(departing_member.chore_logs) == 1

    del_res = await client.delete(
        f"/api/v1/members/{departing_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code == 204

    assignment_id = assignment.id
    log_id = log.id

    db_session.expire_all()

    assert await db_session.get(Member, departing_id) is None

    preserved_assignment = await db_session.get(ChoreAssignment, assignment_id)
    assert preserved_assignment is not None
    assert preserved_assignment.member_id is None

    preserved_log = await db_session.get(ChoreLog, log_id)
    assert preserved_log is not None
    assert preserved_log.actor_member_id is None
    assert preserved_log.log_type == "duty_instance"
    assert preserved_log.note == "Emptied kitchen bin"


@pytest.mark.asyncio
async def test_delete_member_self_deletion_rejected(client: AsyncClient):
    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Self Delete House", "nickname": "SoloAdmin"},
    )
    admin_token = create_res.json()["access_token"]
    admin_id = create_res.json()["member"]["id"]

    del_res = await client.delete(
        f"/api/v1/members/{admin_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code == 400
    assert "own account" in del_res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_delete_last_admin_rejected_and_second_admin_allowed(
    client: AsyncClient, db_session: AsyncSession
):
    from app.events import InMemoryWebSocketPublisher, UnitOfWork
    from app.exceptions import MemberValidationError
    from app.services import household_service

    create_res = await client.post(
        "/api/v1/households",
        json={"name": "Admin Guard House", "nickname": "AdminOne"},
    )
    admin1_token = create_res.json()["access_token"]
    admin1_id = uuid.UUID(create_res.json()["member"]["id"])
    hh_id = uuid.UUID(create_res.json()["household"]["id"])
    invite_code = create_res.json()["household"]["invite_code"]

    # Direct service guard when actor_member_id is omitted
    uow = UnitOfWork(session=db_session, publisher=InMemoryWebSocketPublisher())
    with pytest.raises(MemberValidationError, match="last admin"):
        await household_service.delete_member(
            uow=uow,
            household_id=hh_id,
            member_id=admin1_id,
        )

    # Add a second admin; deleting AdminTwo should succeed while AdminOne remains
    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "AdminTwo"},
    )
    admin2_id = uuid.UUID(join_res.json()["member"]["id"])
    admin2 = await db_session.get(Member, admin2_id)
    admin2.role = "admin"
    await db_session.commit()

    del_res = await client.delete(
        f"/api/v1/members/{admin2_id}",
        headers={"Authorization": f"Bearer {admin1_token}"},
    )
    assert del_res.status_code == 204
    assert await db_session.get(Member, admin2_id) is None


@pytest.mark.asyncio
async def test_list_members_endpoint_scoped_to_household(client: AsyncClient):
    h1 = await client.post("/api/v1/households", json={"name": "Members H1", "nickname": "Alice"})
    t1 = h1.json()["access_token"]
    code1 = h1.json()["household"]["invite_code"]
    await client.post("/api/v1/households/join", json={"invite_code": code1, "nickname": "Bob"})

    h2 = await client.post("/api/v1/households", json={"name": "Members H2", "nickname": "Carol"})
    t2 = h2.json()["access_token"]

    client.cookies.clear()
    unauth = await client.get("/api/v1/members")
    assert unauth.status_code == 401

    res1 = await client.get("/api/v1/members", headers={"Authorization": f"Bearer {t1}"})
    assert res1.status_code == 200
    assert [m["nickname"] for m in res1.json()] == ["Alice", "Bob"]

    res2 = await client.get("/api/v1/members", headers={"Authorization": f"Bearer {t2}"})
    assert res2.status_code == 200
    assert [m["nickname"] for m in res2.json()] == ["Carol"]


@pytest.mark.asyncio
async def test_regenerate_invite_code_broadcasts_ws_event(client: AsyncClient):
    from unittest.mock import AsyncMock, patch

    hh = await client.post("/api/v1/households", json={"name": "WS Invite House", "nickname": "Admin"})
    token = hh.json()["access_token"]
    hh_id = hh.json()["household"]["id"]

    with patch("app.events.ws_manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
        res = await client.patch(
            "/api/v1/households/invite-code",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert res.status_code == 200
        new_code = res.json()["invite_code"]
        mock_broadcast.assert_awaited_once()
        kwargs = mock_broadcast.call_args.kwargs
        assert str(kwargs["household_id"]) == hh_id
        assert kwargs["event"] == "INVITE_CODE_REGENERATED"
        assert kwargs["data"] == {"household_id": hh_id, "invite_code": new_code}


