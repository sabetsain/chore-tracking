"""Data integrity constraints, ChoreLog.log_type, and Appliance.timer_notified_at

Revision ID: 0004_integrity_and_timer_notified
Revises: 0003_custom_appliance_engine
Create Date: 2026-12-26 13:25:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0004_integrity_and_timer_notified"
down_revision: Union[str, None] = "0003_custom_appliance_engine"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _get_fk_name(table_name: str, column_name: str) -> Union[str, None]:
    inspector = sa.inspect(op.get_bind())
    for fk in inspector.get_foreign_keys(table_name):
        if fk.get("constrained_columns") == [column_name]:
            return fk.get("name")
    return None


def upgrade() -> None:
    bind = op.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    # 1. Pre-dedup chore_assignments: keep preferred row per (chore_id, week_start_date)
    # Prefer completed status, then most recent completed_at, then lowest id as deterministic tiebreak.
    # Remove any chore_logs pointing to duplicate assignments first so migration works with or without FK cascade.
    op.execute(
        sa.text(
            """
            DELETE FROM chore_logs
            WHERE assignment_id IN (
                SELECT id FROM (
                    SELECT id,
                           ROW_NUMBER() OVER (
                               PARTITION BY chore_id, week_start_date
                               ORDER BY
                                   CASE WHEN status = 'completed' THEN 0 ELSE 1 END ASC,
                                   CASE WHEN completed_at IS NULL THEN 1 ELSE 0 END ASC,
                                   completed_at DESC,
                                   id ASC
                           ) AS rn
                    FROM chore_assignments
                ) ranked
                WHERE ranked.rn > 1
            )
            """
        )
    )
    op.execute(
        sa.text(
            """
            DELETE FROM chore_assignments
            WHERE id IN (
                SELECT id FROM (
                    SELECT id,
                           ROW_NUMBER() OVER (
                               PARTITION BY chore_id, week_start_date
                               ORDER BY
                                   CASE WHEN status = 'completed' THEN 0 ELSE 1 END ASC,
                                   CASE WHEN completed_at IS NULL THEN 1 ELSE 0 END ASC,
                                   completed_at DESC,
                                   id ASC
                           ) AS rn
                    FROM chore_assignments
                ) ranked
                WHERE ranked.rn > 1
            )
            """
        )
    )

    # 2. Pre-dedup push_subscriptions: keep latest row per endpoint.
    op.execute(
        sa.text(
            """
            DELETE FROM push_subscriptions
            WHERE id IN (
                SELECT id FROM (
                    SELECT id,
                           ROW_NUMBER() OVER (
                               PARTITION BY endpoint
                               ORDER BY created_at DESC, id DESC
                           ) AS rn
                    FROM push_subscriptions
                ) ranked
                WHERE ranked.rn > 1
            )
            """
        )
    )

    # 3. Add unique constraint on chore_assignments(chore_id, week_start_date).
    with op.batch_alter_table("chore_assignments", recreate="auto") as batch_op:
        batch_op.create_unique_constraint(
            "uq_chore_assignment_week", ["chore_id", "week_start_date"]
        )

    # 4. Add unique constraint on push_subscriptions(endpoint).
    with op.batch_alter_table("push_subscriptions", recreate="auto") as batch_op:
        batch_op.create_unique_constraint(
            "uq_push_subscriptions_endpoint", ["endpoint"]
        )

    # 5. Update chore_logs: nullable actor_member_id with ON DELETE SET NULL, add log_type + check constraint.
    if is_sqlite:
        # On SQLite the original FK in 0001 is unnamed, so recreate the table explicitly to swap ON DELETE CASCADE -> SET NULL.
        op.execute(
            sa.text(
                """
                CREATE TABLE chore_logs_new (
                    id CHAR(32) NOT NULL PRIMARY KEY,
                    assignment_id CHAR(32) NOT NULL,
                    actor_member_id CHAR(32),
                    log_type VARCHAR(20) NOT NULL DEFAULT 'duty_instance',
                    note TEXT,
                    logged_at DATETIME DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
                    CONSTRAINT ck_chore_log_type CHECK (log_type IN ('duty_instance', 'swap')),
                    FOREIGN KEY(assignment_id) REFERENCES chore_assignments (id) ON DELETE CASCADE,
                    CONSTRAINT fk_chore_logs_actor_member_id FOREIGN KEY(actor_member_id) REFERENCES members (id) ON DELETE SET NULL
                )
                """
            )
        )
        op.execute(
            sa.text(
                """
                INSERT INTO chore_logs_new (id, assignment_id, actor_member_id, log_type, note, logged_at)
                SELECT id, assignment_id, actor_member_id, 'duty_instance', note, logged_at
                FROM chore_logs
                """
            )
        )
        op.execute(sa.text("DROP TABLE chore_logs"))
        op.execute(sa.text("ALTER TABLE chore_logs_new RENAME TO chore_logs"))
        op.create_index("ix_chore_logs_assignment_id", "chore_logs", ["assignment_id"], unique=False)
        op.create_index("ix_chore_logs_actor_member_id", "chore_logs", ["actor_member_id"], unique=False)
    else:
        fk_name = _get_fk_name("chore_logs", "actor_member_id")
        with op.batch_alter_table("chore_logs", recreate="auto") as batch_op:
            if fk_name:
                batch_op.drop_constraint(fk_name, type_="foreignkey")
            batch_op.alter_column(
                "actor_member_id", existing_type=sa.UUID(), nullable=True
            )
            batch_op.create_foreign_key(
                "fk_chore_logs_actor_member_id",
                "members",
                ["actor_member_id"],
                ["id"],
                ondelete="SET NULL",
            )
            batch_op.add_column(
                sa.Column(
                    "log_type",
                    sa.String(length=20),
                    nullable=False,
                    server_default="duty_instance",
                )
            )
            batch_op.create_check_constraint(
                "ck_chore_log_type", "log_type IN ('duty_instance', 'swap')"
            )

    # 6. Add appliances.timer_notified_at for server-side timer sweeper (Iteration 5).
    with op.batch_alter_table("appliances", recreate="auto") as batch_op:
        batch_op.add_column(
            sa.Column("timer_notified_at", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade() -> None:
    bind = op.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    # 6. Drop appliances.timer_notified_at.
    with op.batch_alter_table("appliances", recreate="auto") as batch_op:
        batch_op.drop_column("timer_notified_at")

    # 5. Revert chore_logs: remove rows with NULL actor_member_id before restoring NOT NULL + ON DELETE CASCADE.
    op.execute(sa.text("DELETE FROM chore_logs WHERE actor_member_id IS NULL"))

    if is_sqlite:
        op.execute(
            sa.text(
                """
                CREATE TABLE chore_logs_old (
                    id CHAR(32) NOT NULL PRIMARY KEY,
                    assignment_id CHAR(32) NOT NULL,
                    actor_member_id CHAR(32) NOT NULL,
                    note TEXT,
                    logged_at DATETIME DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
                    FOREIGN KEY(assignment_id) REFERENCES chore_assignments (id) ON DELETE CASCADE,
                    FOREIGN KEY(actor_member_id) REFERENCES members (id) ON DELETE CASCADE
                )
                """
            )
        )
        op.execute(
            sa.text(
                """
                INSERT INTO chore_logs_old (id, assignment_id, actor_member_id, note, logged_at)
                SELECT id, assignment_id, actor_member_id, note, logged_at
                FROM chore_logs
                """
            )
        )
        op.execute(sa.text("DROP TABLE chore_logs"))
        op.execute(sa.text("ALTER TABLE chore_logs_old RENAME TO chore_logs"))
        op.create_index("ix_chore_logs_assignment_id", "chore_logs", ["assignment_id"], unique=False)
        op.create_index("ix_chore_logs_actor_member_id", "chore_logs", ["actor_member_id"], unique=False)
    else:
        fk_name = _get_fk_name("chore_logs", "actor_member_id")
        with op.batch_alter_table("chore_logs", recreate="auto") as batch_op:
            batch_op.drop_constraint("ck_chore_log_type", type_="check")
            batch_op.drop_column("log_type")
            if fk_name:
                batch_op.drop_constraint(fk_name, type_="foreignkey")
            batch_op.alter_column(
                "actor_member_id", existing_type=sa.UUID(), nullable=False
            )
            batch_op.create_foreign_key(
                None,
                "members",
                ["actor_member_id"],
                ["id"],
                ondelete="CASCADE",
            )

    # 4. Drop unique constraint on push_subscriptions(endpoint).
    with op.batch_alter_table("push_subscriptions", recreate="auto") as batch_op:
        batch_op.drop_constraint("uq_push_subscriptions_endpoint", type_="unique")

    # 3. Drop unique constraint on chore_assignments(chore_id, week_start_date).
    with op.batch_alter_table("chore_assignments", recreate="auto") as batch_op:
        batch_op.drop_constraint("uq_chore_assignment_week", type_="unique")
