import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import ChoreAssignment


@pytest.mark.asyncio
async def test_swap_chore_assignments_success(client: AsyncClient, db_session: AsyncSession):
    # Setup household with Alice and Bob
    hh_res = await client.post(
        "/api/v1/households",
        json={"name": "Swap House", "nickname": "Alice"},
    )
    alice_token = hh_res.json()["access_token"]
    alice_id = hh_res.json()["member"]["id"]
    invite_code = hh_res.json()["household"]["invite_code"]

    join_bob = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Bob"},
    )
    bob_token = join_bob.json()["access_token"]
    bob_id = join_bob.json()["member"]["id"]

    # Activate rotation
    await client.post("/api/v1/chores/rotation/activate", headers={"Authorization": f"Bearer {alice_token}"})

    # Alice creates 2 chores: "Dishes" and "Mop" (equal weight 2)
    c1_res = await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Dishes", "effort_weight": 2},
    )
    c2_res = await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Mop", "effort_weight": 2},
    )
    c1_id = c1_res.json()["id"]
    c2_id = c2_res.json()["id"]

    week_str = "2026-08-23"
    assign_res = await client.get(
        f"/api/v1/chores/assignments?week_start_date={week_str}",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    assignments = {a["chore_id"]: a for a in assign_res.json()}
    dishes_assign = assignments[c1_id]
    mop_assign = assignments[c2_id]

    assert dishes_assign["member_id"] == bob_id
    assert mop_assign["member_id"] == alice_id

    # Alice initiates swap: swap her Mop assignment with Bob's Dishes assignment
    swap_res = await client.post(
        f"/api/v1/chores/assignments/{mop_assign['id']}/swap",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"target_assignment_id": dishes_assign["id"]},
    )
    assert swap_res.status_code == 200
    updated_mop = swap_res.json()
    assert updated_mop["member_id"] == bob_id

    # Verify Bob now has Mop and Alice has Dishes
    db_dishes = await db_session.get(ChoreAssignment, uuid.UUID(dishes_assign["id"]))
    db_mop = await db_session.get(ChoreAssignment, uuid.UUID(mop_assign["id"]))
    assert str(db_dishes.member_id) == alice_id
    assert str(db_mop.member_id) == bob_id



@pytest.mark.asyncio
async def test_swap_chore_same_assignment_fails(client: AsyncClient):
    hh_res = await client.post(
        "/api/v1/households",
        json={"name": "Same Swap House", "nickname": "Alice"},
    )
    alice_token = hh_res.json()["access_token"]

    await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Dishes", "effort_weight": 2},
    )

    assign_res = await client.get(
        "/api/v1/chores/assignments?week_start_date=2026-08-23",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    a_id = assign_res.json()[0]["id"]

    swap_res = await client.post(
        f"/api/v1/chores/assignments/{a_id}/swap",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"target_assignment_id": a_id},
    )
    assert swap_res.status_code == 400


@pytest.mark.asyncio
async def test_swap_chore_different_weeks_fails(client: AsyncClient):
    hh_res = await client.post(
        "/api/v1/households",
        json={"name": "Diff Weeks House", "nickname": "Alice"},
    )
    alice_token = hh_res.json()["access_token"]
    invite_code = hh_res.json()["household"]["invite_code"]

    await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Bob"},
    )

    await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Dishes", "effort_weight": 2},
    )

    # Week 1 assignment
    w1_res = await client.get(
        "/api/v1/chores/assignments?week_start_date=2026-08-23",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    w1_id = w1_res.json()[0]["id"]

    # Week 2 assignment
    w2_res = await client.get(
        "/api/v1/chores/assignments?week_start_date=2026-08-30",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    w2_id = w2_res.json()[0]["id"]

    # Attempt to swap week 1 with week 2
    swap_res = await client.post(
        f"/api/v1/chores/assignments/{w1_id}/swap",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"target_assignment_id": w2_id},
    )
    assert swap_res.status_code == 400


@pytest.mark.asyncio
async def test_swap_completed_chore_fails(client: AsyncClient):
    hh_res = await client.post(
        "/api/v1/households",
        json={"name": "Comp Swap House", "nickname": "Alice"},
    )
    alice_token = hh_res.json()["access_token"]
    invite_code = hh_res.json()["household"]["invite_code"]

    await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "Bob"},
    )

    # Activate rotation
    await client.post("/api/v1/chores/rotation/activate", headers={"Authorization": f"Bearer {alice_token}"})

    await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Dishes", "effort_weight": 2},
    )
    await client.post(
        "/api/v1/chores",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"title": "Mop", "effort_weight": 3},
    )

    assign_res = await client.get(
        "/api/v1/chores/assignments?week_start_date=2026-08-23",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    a1_id = assign_res.json()[0]["id"]
    a2_id = assign_res.json()[1]["id"]

    # Complete a1
    await client.post(
        f"/api/v1/chores/assignments/{a1_id}/complete",
        headers={"Authorization": f"Bearer {alice_token}"},
    )

    # Attempt swap
    swap_res = await client.post(
        f"/api/v1/chores/assignments/{a1_id}/swap",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"target_assignment_id": a2_id},
    )
    assert swap_res.status_code == 400


@pytest.mark.asyncio
async def test_swap_cross_household_returns_404(client: AsyncClient):
    # Household 1
    h1 = await client.post("/api/v1/households", json={"name": "H1", "nickname": "User1"})
    token1 = h1.json()["access_token"]
    await client.post("/api/v1/chores", headers={"Authorization": f"Bearer {token1}"}, json={"title": "H1 Chore"})
    a1_res = await client.get("/api/v1/chores/assignments?week_start_date=2026-08-23", headers={"Authorization": f"Bearer {token1}"})
    a1_id = a1_res.json()[0]["id"]

    # Household 2
    h2 = await client.post("/api/v1/households", json={"name": "H2", "nickname": "User2"})
    token2 = h2.json()["access_token"]
    await client.post("/api/v1/chores", headers={"Authorization": f"Bearer {token2}"}, json={"title": "H2 Chore"})
    a2_res = await client.get("/api/v1/chores/assignments?week_start_date=2026-08-23", headers={"Authorization": f"Bearer {token2}"})
    a2_id = a2_res.json()[0]["id"]

    swap_res = await client.post(
        f"/api/v1/chores/assignments/{a1_id}/swap",
        headers={"Authorization": f"Bearer {token1}"},
        json={"target_assignment_id": a2_id},
    )
    assert swap_res.status_code == 404


@pytest.mark.asyncio
async def test_swap_writes_audit_log_dual_broadcast_and_enforces_guards(
    client: AsyncClient, db_session: AsyncSession
):
    from unittest.mock import AsyncMock, patch
    from app.models import ChoreLog

    hh = await client.post("/api/v1/households", json={"name": "Swap Guard House", "nickname": "Alice"})
    alice_token = hh.json()["access_token"]
    alice_id = hh.json()["member"]["id"]
    invite_code = hh.json()["household"]["invite_code"]

    bob_res = await client.post("/api/v1/households/join", json={"invite_code": invite_code, "nickname": "Bob"})
    bob_token = bob_res.json()["access_token"]
    bob_id = bob_res.json()["member"]["id"]

    charlie_res = await client.post("/api/v1/households/join", json={"invite_code": invite_code, "nickname": "Charlie"})
    charlie_token = charlie_res.json()["access_token"]

    await client.post("/api/v1/chores/rotation/activate", headers={"Authorization": f"Bearer {alice_token}"})
    await client.post("/api/v1/chores", headers={"Authorization": f"Bearer {alice_token}"}, json={"title": "Sweep", "effort_weight": 2})
    await client.post("/api/v1/chores", headers={"Authorization": f"Bearer {alice_token}"}, json={"title": "Mop", "effort_weight": 2})

    assignments = (await client.get("/api/v1/chores/assignments", headers={"Authorization": f"Bearer {alice_token}"})).json()
    alice_a = next(a for a in assignments if a["member_id"] == alice_id)
    bob_a = next(a for a in assignments if a["member_id"] == bob_id)

    # Charlie (non-owner, non-admin) cannot initiate swap on Alice's chore
    forbidden = await client.post(
        f"/api/v1/chores/assignments/{alice_a['id']}/swap",
        headers={"Authorization": f"Bearer {charlie_token}"},
        json={"target_assignment_id": bob_a["id"]},
    )
    assert forbidden.status_code == 403

    # Cannot swap with away member's chore
    await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {bob_token}"},
        json={"status": "away"},
    )
    away_res = await client.post(
        f"/api/v1/chores/assignments/{alice_a['id']}/swap",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"target_assignment_id": bob_a["id"]},
    )
    assert away_res.status_code == 400
    await client.patch(
        "/api/v1/members/me/status",
        headers={"Authorization": f"Bearer {bob_token}"},
        json={"status": "active"},
    )

    # Valid swap writes log_type='swap' and broadcasts both assignment and assignments[]
    with patch("app.services.chore_service.ws_manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
        ok = await client.post(
            f"/api/v1/chores/assignments/{alice_a['id']}/swap",
            headers={"Authorization": f"Bearer {alice_token}"},
            json={"target_assignment_id": bob_a["id"]},
        )
        assert ok.status_code == 200
        assert ok.json()["duty_instances_count"] == 0
        mock_broadcast.assert_awaited_once()
        data = mock_broadcast.call_args.kwargs["data"]
        assert data["action"] == "swapped"
        assert data["assignment"]["id"] == alice_a["id"]
        assert len(data["assignments"]) == 2
        assert {a["id"] for a in data["assignments"]} == {alice_a["id"], bob_a["id"]}

    logs = (
        await db_session.execute(
            select(ChoreLog).where(ChoreLog.assignment_id == uuid.UUID(alice_a["id"]))
        )
    ).scalars().all()
    assert len(logs) == 1
    assert logs[0].log_type == "swap"
    assert "Swapped" in (logs[0].note or "")

