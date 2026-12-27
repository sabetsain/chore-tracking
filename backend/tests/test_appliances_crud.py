import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Appliance, ApplianceStateLog
from app.websocket import ws_manager
from tests.conftest import MockWebSocket


@pytest.mark.asyncio
async def test_list_appliances_default_seeded(client: AsyncClient):
    # Create household
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Appliance House", "nickname": "Alice"},
    )
    assert create_hh.status_code == 201
    token = create_hh.json()["access_token"]
    hh_id = create_hh.json()["household"]["id"]

    # List appliances
    res = await client.get(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    appliances = res.json()
    assert len(appliances) == 3

    names = [a["name"] for a in appliances]
    assert "Dishwasher" in names
    assert "Washer" in names
    assert "Dryer" in names

    for app in appliances:
        assert app["household_id"] == hh_id
        assert app["state_updated_at"] is not None
        assert "id" in app
        assert app["type"] in ["dishwasher", "washer", "dryer"]
        assert app["timer_enabled"] is True

    app_map = {a["name"]: a for a in appliances}
    assert app_map["Dishwasher"]["current_state"] == "dirty"
    assert app_map["Dishwasher"]["state_step_1"] == "dirty"
    assert app_map["Dishwasher"]["state_step_2"] == "running"
    assert app_map["Dishwasher"]["state_step_3"] == "needs_attention"
    assert app_map["Dishwasher"]["default_timer_minutes"] == 60
    assert app_map["Dishwasher"]["next_state"] == "running"

    assert app_map["Washer"]["current_state"] == "empty"
    assert app_map["Washer"]["state_step_1"] == "empty"
    assert app_map["Washer"]["state_step_2"] == "running"
    assert app_map["Washer"]["state_step_3"] == "needs_attention"
    assert app_map["Washer"]["default_timer_minutes"] == 45
    assert app_map["Washer"]["next_state"] == "running"


@pytest.mark.asyncio
async def test_create_custom_appliance_success(client: AsyncClient, db_session: AsyncSession):
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Custom Appliance House", "nickname": "Bob"},
    )
    token = create_hh.json()["access_token"]
    member_id = create_hh.json()["member"]["id"]
    hh_id = create_hh.json()["household"]["id"]

    payload = {
        "name": "Espresso Machine",
        "type": "custom",
    }
    res = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json=payload,
    )
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Espresso Machine"
    assert data["type"] == "custom"
    assert data["current_state"] == "empty"
    assert data["household_id"] == hh_id
    assert data["state_updated_at"] is not None
    assert data["updated_by_member_id"] == member_id
    assert data["updated_by_member"] is not None
    assert data["updated_by_member"]["nickname"] == "Bob"

    # Verify in DB
    app_id = uuid.UUID(data["id"])
    db_app = await db_session.get(Appliance, app_id)
    assert db_app is not None
    assert db_app.name == "Espresso Machine"
    assert db_app.current_state == "empty"


@pytest.mark.asyncio
async def test_create_custom_appliance_default_type(client: AsyncClient):
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Default Type House", "nickname": "Charlie"},
    )
    token = create_hh.json()["access_token"]

    payload = {"name": "Robovac"}
    res = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json=payload,
    )
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Robovac"
    assert data["type"] == "custom"
    assert data["current_state"] == "empty"


@pytest.mark.asyncio
async def test_list_appliances_cross_household_isolation(client: AsyncClient):
    # Household 1
    h1 = await client.post(
        "/api/v1/households",
        json={"name": "House 1", "nickname": "User1"},
    )
    token1 = h1.json()["access_token"]

    # Household 2
    h2 = await client.post(
        "/api/v1/households",
        json={"name": "House 2", "nickname": "User2"},
    )
    token2 = h2.json()["access_token"]

    # Add custom appliance to House 1
    await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token1}"},
        json={"name": "H1 Air Fryer"},
    )

    # Add custom appliance to House 2
    await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token2}"},
        json={"name": "H2 Blender"},
    )

    # House 1 list: 3 default + 1 custom = 4
    res1 = await client.get(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token1}"},
    )
    assert res1.status_code == 200
    apps1 = res1.json()
    assert len(apps1) == 4
    names1 = [a["name"] for a in apps1]
    assert "H1 Air Fryer" in names1
    assert "H2 Blender" not in names1

    # House 2 list: 3 default + 1 custom = 4
    res2 = await client.get(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token2}"},
    )
    assert res2.status_code == 200
    apps2 = res2.json()
    assert len(apps2) == 4
    names2 = [a["name"] for a in apps2]
    assert "H2 Blender" in names2
    assert "H1 Air Fryer" not in names2


@pytest.mark.asyncio
async def test_appliances_unauthenticated_returns_401(client: AsyncClient):
    res_get = await client.get("/api/v1/appliances")
    assert res_get.status_code == 401

    res_post = await client.post("/api/v1/appliances", json={"name": "Test"})
    assert res_post.status_code == 401


@pytest.mark.asyncio
async def test_create_custom_appliance_with_cycle_steps_and_timer(client: AsyncClient):
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Espresso House", "nickname": "Barista"},
    )
    token = create_hh.json()["access_token"]

    payload = {
        "name": "Espresso Machine",
        "icon": "coffee",
        "cycle_steps": ["empty", "running", "needs_attention"],
        "timer_enabled": True,
        "default_timer_minutes": 15,
    }
    res = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json=payload,
    )
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Espresso Machine"
    assert data["type"] == "coffee"
    assert data["icon"] == "coffee"
    assert data["state_step_1"] == "empty"
    assert data["state_step_2"] == "running"
    assert data["state_step_3"] == "needs_attention"
    assert data["state_step_4"] is None
    assert data["state_step_5"] is None
    assert data["current_state"] == "empty"
    assert data["next_state"] == "running"
    assert data["timer_enabled"] is True
    assert data["default_timer_minutes"] == 15


@pytest.mark.asyncio
async def test_create_custom_appliance_invalid_steps_fails(client: AsyncClient):
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Bad Steps House", "nickname": "Tester"},
    )
    token = create_hh.json()["access_token"]

    # Only 1 step (< 2)
    res_one = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Bad 1", "cycle_steps": ["empty"]},
    )
    assert res_one.status_code == 422

    # Invalid state string
    res_bad = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Bad 2", "cycle_steps": ["empty", "exploding"]},
    )
    assert res_bad.status_code == 422


@pytest.mark.asyncio
async def test_update_appliance_put_success_and_auto_reset(client: AsyncClient):
    create_hh = await client.post(
        "/api/v1/households",
        json={"name": "Edit App House", "nickname": "Alice"},
    )
    token = create_hh.json()["access_token"]

    # Create appliance
    c_res = await client.post(
        "/api/v1/appliances",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Robovac",
            "icon": "bot",
            "cycle_steps": ["empty", "running", "needs_attention"],
            "timer_enabled": True,
            "default_timer_minutes": 30,
        },
    )
    app_id = c_res.json()["id"]

    # Start running
    run_res = await client.post(
        f"/api/v1/appliances/{app_id}/state",
        headers={"Authorization": f"Bearer {token}"},
        json={"to_state": "running", "timer_duration_minutes": 30},
    )
    assert run_res.status_code == 200
    assert run_res.json()["current_state"] == "running"
    assert run_res.json()["timer_duration_minutes"] == 30

    # PUT update: modify cycle steps to ['dirty', 'running', 'clean']
    put_res = await client.put(
        f"/api/v1/appliances/{app_id}",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Super Robovac",
            "cycle_steps": ["dirty", "running", "clean"],
            "default_timer_minutes": 45,
        },
    )
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["name"] == "Super Robovac"
    assert updated["state_step_1"] == "dirty"
    assert updated["state_step_2"] == "running"
    assert updated["state_step_3"] == "clean"
    # Auto-resets current_state to new step 1 and clears timers!
    assert updated["current_state"] == "dirty"
    assert updated["timer_duration_minutes"] is None
    assert updated["timer_started_at"] is None
    assert updated["timer_ends_at"] is None
    assert updated["default_timer_minutes"] == 45
    assert updated["next_state"] == "running"


@pytest.mark.asyncio
async def test_update_appliance_cross_household_returns_404(client: AsyncClient):
    h1 = await client.post("/api/v1/households", json={"name": "H1", "nickname": "U1"})
    t1 = h1.json()["access_token"]
    h2 = await client.post("/api/v1/households", json={"name": "H2", "nickname": "U2"})
    t2 = h2.json()["access_token"]

    app1 = (await client.get("/api/v1/appliances", headers={"Authorization": f"Bearer {t1}"})).json()[0]

    put_res = await client.put(
        f"/api/v1/appliances/{app1['id']}",
        headers={"Authorization": f"Bearer {t2}"},
        json={"name": "Hacked Name"},
    )
    assert put_res.status_code == 404


@pytest.mark.asyncio
async def test_duplicate_cycle_steps_rejected_on_create_and_update(client: AsyncClient):
    hh = await client.post("/api/v1/households", json={"name": "Dup Steps", "nickname": "U1"})
    token = hh.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    res_dup = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={"name": "Loop Washer", "cycle_steps": ["empty", "running", "empty"]},
    )
    assert res_dup.status_code == 422

    res_pos_dup = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={"name": "Pos Dup", "state_step_1": "empty", "state_step_2": "empty"},
    )
    assert res_pos_dup.status_code == 422

    apps = (await client.get("/api/v1/appliances", headers=headers)).json()
    app_id = apps[0]["id"]
    put_dup = await client.put(
        f"/api/v1/appliances/{app_id}",
        headers=headers,
        json={"cycle_steps": ["dirty", "running", "dirty"]},
    )
    assert put_dup.status_code == 422


@pytest.mark.asyncio
async def test_type_takes_precedence_over_icon_alias(client: AsyncClient):
    hh = await client.post("/api/v1/households", json={"name": "Icon Prec", "nickname": "U1"})
    token = hh.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Both provided: type wins
    res_both = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={"name": "Type Wins", "type": "washer", "icon": "coffee"},
    )
    assert res_both.status_code == 201
    assert res_both.json()["type"] == "washer"
    assert res_both.json()["icon"] == "washer"

    app_id = res_both.json()["id"]
    put_both = await client.put(
        f"/api/v1/appliances/{app_id}",
        headers=headers,
        json={"type": "dryer", "icon": "bot"},
    )
    assert put_both.status_code == 200
    assert put_both.json()["type"] == "dryer"

    # Explicit type="custom" still wins over deprecated icon alias
    res_custom = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={"name": "Explicit Custom", "type": "custom", "icon": "coffee"},
    )
    assert res_custom.status_code == 201
    assert res_custom.json()["type"] == "custom"

    # Only icon provided: acts as deprecated alias
    res_icon = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={"name": "Icon Only", "icon": "coffee"},
    )
    assert res_icon.status_code == 201
    assert res_icon.json()["type"] == "coffee"


@pytest.mark.asyncio
async def test_default_timer_bounds_and_partial_null_updates(client: AsyncClient):
    hh = await client.post("/api/v1/households", json={"name": "Bounds House", "nickname": "U1"})
    token = hh.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create timer > 720 or <= 0 fails
    assert (
        await client.post(
            "/api/v1/appliances",
            headers=headers,
            json={"name": "Too Long", "timer_enabled": True, "default_timer_minutes": 721},
        )
    ).status_code == 422
    assert (
        await client.post(
            "/api/v1/appliances",
            headers=headers,
            json={"name": "Zero", "timer_enabled": True, "default_timer_minutes": 0},
        )
    ).status_code == 422

    created = await client.post(
        "/api/v1/appliances",
        headers=headers,
        json={
            "name": "Kettle",
            "cycle_steps": ["empty", "running", "clean"],
            "timer_enabled": True,
            "default_timer_minutes": 15,
        },
    )
    assert created.status_code == 201
    app_id = created.json()["id"]

    # Update timer > 720 fails
    assert (
        await client.put(
            f"/api/v1/appliances/{app_id}",
            headers=headers,
            json={"default_timer_minutes": 721},
        )
    ).status_code == 422

    # Partial null update clears default_timer_minutes and state_step_3
    cleared = await client.put(
        f"/api/v1/appliances/{app_id}",
        headers=headers,
        json={"default_timer_minutes": None, "state_step_3": None},
    )
    assert cleared.status_code == 200
    data = cleared.json()
    assert data["default_timer_minutes"] is None
    assert data["state_step_3"] is None
    assert data["state_step_1"] == "empty"
    assert data["state_step_2"] == "running"


@pytest.mark.asyncio
async def test_delete_appliance_success_cascades_logs_and_broadcasts_ws(
    client: AsyncClient, db_session: AsyncSession, make_household
):
    hh = await make_household(name="Delete House", nickname="Alice")
    household_id = uuid.UUID(hh["household"]["id"])
    member_id = uuid.UUID(hh["member"]["id"])
    headers = hh["headers"]

    mock_ws = MockWebSocket()
    ws_manager.active_connections[household_id] = {mock_ws: member_id}
    try:
        created = await client.post(
            "/api/v1/appliances",
            headers=headers,
            json={
                "name": "Temp Kettle",
                "cycle_steps": ["empty", "running", "needs_attention"],
                "timer_enabled": True,
                "default_timer_minutes": 10,
            },
        )
        assert created.status_code == 201
        app_id = created.json()["id"]
        app_uuid = uuid.UUID(app_id)

        # Trigger state transition so an ApplianceStateLog row exists
        transition = await client.post(
            f"/api/v1/appliances/{app_id}/state",
            headers=headers,
            json={"to_state": "running", "timer_duration_minutes": 10},
        )
        assert transition.status_code == 200

        logs_before = (
            await db_session.execute(
                select(ApplianceStateLog).where(ApplianceStateLog.appliance_id == app_uuid)
            )
        ).scalars().all()
        assert len(logs_before) == 1

        del_res = await client.delete(f"/api/v1/appliances/{app_id}", headers=headers)
        assert del_res.status_code == 204
        assert del_res.content == b""

        # Appliance and its state logs are deleted (via ON DELETE CASCADE)
        assert await db_session.get(Appliance, app_uuid) is None
        logs_after = (
            await db_session.execute(
                select(ApplianceStateLog).where(ApplianceStateLog.appliance_id == app_uuid)
            )
        ).scalars().all()
        assert logs_after == []

        # Confirm WS broadcast
        deleted_events = [m for m in mock_ws.messages if m.get("event") == "APPLIANCE_DELETED"]
        assert len(deleted_events) == 1
        assert deleted_events[0]["data"] == {"appliance_id": app_id}

        # Subsequent GET returns 404
        get_res = await client.get(f"/api/v1/appliances/{app_id}", headers=headers)
        assert get_res.status_code == 404
    finally:
        ws_manager.disconnect(household_id, mock_ws)


@pytest.mark.asyncio
async def test_delete_appliance_allowed_for_non_admin_member(client: AsyncClient, make_household):
    hh = await make_household(name="Shared House", nickname="AdminUser")
    invite_code = hh["household"]["invite_code"]

    join_res = await client.post(
        "/api/v1/households/join",
        json={"invite_code": invite_code, "nickname": "RegularMember"},
    )
    assert join_res.status_code == 200
    member_headers = {"Authorization": f"Bearer {join_res.json()['access_token']}"}
    assert join_res.json()["member"]["role"] == "member"

    apps = (await client.get("/api/v1/appliances", headers=member_headers)).json()
    app_id = apps[0]["id"]

    del_res = await client.delete(f"/api/v1/appliances/{app_id}", headers=member_headers)
    assert del_res.status_code == 204


@pytest.mark.asyncio
async def test_delete_appliance_cross_household_nonexistent_and_unauth(
    client: AsyncClient, make_household
):
    h1 = await make_household(name="H1", nickname="U1")
    h2 = await make_household(name="H2", nickname="U2")

    app1_id = (await client.get("/api/v1/appliances", headers=h1["headers"])).json()[0]["id"]

    # Unauthenticated -> 401
    client.cookies.clear()
    unauth_res = await client.delete(f"/api/v1/appliances/{app1_id}")
    assert unauth_res.status_code == 401

    # Cross-household -> 404
    cross_res = await client.delete(f"/api/v1/appliances/{app1_id}", headers=h2["headers"])
    assert cross_res.status_code == 404

    # Nonexistent ID -> 404
    missing_res = await client.delete(
        f"/api/v1/appliances/{uuid.uuid4()}", headers=h1["headers"]
    )
    assert missing_res.status_code == 404

    # Original appliance is untouched
    still_there = await client.get(f"/api/v1/appliances/{app1_id}", headers=h1["headers"])
    assert still_there.status_code == 200



