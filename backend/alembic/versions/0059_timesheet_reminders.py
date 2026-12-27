"""Weekly timesheet reminders to staff

Revision ID: 0059
Revises: 0058

Adds the company switch (off), each person's own opt-out (on) and the once-only guard. No existing
data changes. MSP-level data (no client), so no organization_id and no RLS, like timesheets.
"""

import sqlalchemy as sa

from alembic import op

revision = "0059"
down_revision = "0058"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.add_column(
        "settings",
        sa.Column(
            "timesheet_reminders_enabled",
            sa.Boolean,
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "users",
        sa.Column("notify_timesheet", sa.Boolean, nullable=False, server_default=sa.text("true")),
    )
    op.create_table(
        "timesheet_reminders",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("week_start", sa.Date, nullable=False),
        sa.Column(
            "email_message_id", sa.BigInteger, sa.ForeignKey("email_messages.id"), nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("user_id", "week_start", name="uq_timesheet_reminders_once"),
    )
    op.execute(f"GRANT SELECT, INSERT ON timesheet_reminders TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("timesheet_reminders")
    op.drop_column("users", "notify_timesheet")
    op.drop_column("settings", "timesheet_reminders_enabled")
