import logging
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Protocol, Sequence
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

logger = logging.getLogger(__name__)

EPOCH_DATE = date(2026, 1, 4)


class RotatableChore(Protocol):
    id: uuid.UUID
    effort_weight: int
    created_at: datetime


class RotatableMember(Protocol):
    id: uuid.UUID


def get_current_week_start(
    d: Optional[date] = None,
    tz_name: Optional[str] = None,
) -> date:
    if d is None:
        if tz_name:
            try:
                tz = ZoneInfo(tz_name)
            except (ZoneInfoNotFoundError, KeyError, ValueError):
                logger.warning("Invalid household timezone '%s'; falling back to UTC", tz_name)
                tz = timezone.utc
            d = datetime.now(tz).date()
        else:
            d = datetime.now(timezone.utc).date()
    # Sunday is week start date: Sunday is weekday 6, Monday is 0
    days_since_sunday = (d.weekday() + 1) % 7
    return d - timedelta(days=days_since_sunday)


def partition_chores_lpt(
    active_chores: Sequence[RotatableChore],
    active_members: Sequence[RotatableMember],
    week_start_date: date,
) -> dict[uuid.UUID, uuid.UUID]:
    """Pure Greedy LPT partitioning with cyclical weekly bucket rotation."""
    n = len(active_members)
    if n == 0:
        return {}

    sorted_chores = sorted(
        active_chores,
        key=lambda c: (-c.effort_weight, c.created_at, c.id),
    )

    buckets: list[list[RotatableChore]] = [[] for _ in range(n)]
    bucket_weights = [0 for _ in range(n)]

    for chore in sorted_chores:
        b = min(range(n), key=lambda idx: (bucket_weights[idx], idx))
        buckets[b].append(chore)
        bucket_weights[b] += chore.effort_weight

    week_index = (week_start_date - EPOCH_DATE).days // 7
    chore_to_member: dict[uuid.UUID, uuid.UUID] = {}

    for b in range(n):
        assignee = active_members[(b - week_index) % n]
        for chore in buckets[b]:
            chore_to_member[chore.id] = assignee.id

    return chore_to_member


def pick_lowest_bucket_member(
    active_members: Sequence[RotatableMember],
    current_weights: dict[uuid.UUID, int],
) -> Optional[uuid.UUID]:
    """Select the active member with the lowest current cumulative effort weight (tie-break by member order)."""
    if not active_members:
        return None
    chosen = min(
        enumerate(active_members),
        key=lambda item: (current_weights.get(item[1].id, 0), item[0]),
    )[1]
    return chosen.id
