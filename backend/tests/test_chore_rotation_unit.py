"""Pure unit tests for services/chores/rotation.py (zero DB/WS/HTTP dependencies)."""

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone

from app.services.chores.rotation import (
    EPOCH_DATE,
    get_current_week_start,
    partition_chores_lpt,
    pick_lowest_bucket_member,
)


@dataclass
class FakeChore:
    id: uuid.UUID
    effort_weight: int
    created_at: datetime


@dataclass
class FakeMember:
    id: uuid.UUID


def test_get_current_week_start_sunday_anchored():
    # Sunday stays Sunday
    assert get_current_week_start(date(2026, 12, 20)) == date(2026, 12, 20)
    # Saturday rolls back to preceding Sunday
    assert get_current_week_start(date(2026, 12, 26)) == date(2026, 12, 20)
    # Monday rolls back 1 day
    assert get_current_week_start(date(2026, 12, 21)) == date(2026, 12, 20)


def test_partition_chores_lpt_empty_members():
    c = FakeChore(uuid.uuid4(), 3, datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert partition_chores_lpt([c], [], EPOCH_DATE) == {}


def test_partition_chores_lpt_balances_and_rotates_weekly():
    m1 = FakeMember(uuid.UUID("00000000-0000-0000-0000-000000000001"))
    m2 = FakeMember(uuid.UUID("00000000-0000-0000-0000-000000000002"))
    t = datetime(2026, 1, 1, tzinfo=timezone.utc)
    chores = [
        FakeChore(uuid.UUID("00000000-0000-0000-0000-000000000010"), 5, t),
        FakeChore(uuid.UUID("00000000-0000-0000-0000-000000000011"), 3, t),
        FakeChore(uuid.UUID("00000000-0000-0000-0000-000000000012"), 2, t),
    ]

    w0 = partition_chores_lpt(chores, [m1, m2], EPOCH_DATE)
    # LPT puts 5 in bucket 0, 3+2=5 in bucket 1
    assert w0[chores[0].id] == m1.id
    assert w0[chores[1].id] == m2.id
    assert w0[chores[2].id] == m2.id

    # Next week shifts buckets cyclically
    from datetime import timedelta

    w1 = partition_chores_lpt(chores, [m1, m2], EPOCH_DATE + timedelta(days=7))
    assert w1[chores[0].id] == m2.id
    assert w1[chores[1].id] == m1.id
    assert w1[chores[2].id] == m1.id


def test_pick_lowest_bucket_member_tiebreaks_by_order():
    m1 = FakeMember(uuid.uuid4())
    m2 = FakeMember(uuid.uuid4())
    m3 = FakeMember(uuid.uuid4())

    assert pick_lowest_bucket_member([], {}) is None
    assert pick_lowest_bucket_member([m1, m2, m3], {m1.id: 5, m2.id: 2, m3.id: 2}) == m2.id
    assert pick_lowest_bucket_member([m1, m2, m3], {m1.id: 5, m2.id: 4, m3.id: 1}) == m3.id
