"""Automatic sending of prepared billing emails, off for everyone

Revision ID: 0058
Revises: 0057

Both switches are a "since" time and start empty (off). Sending needs the one in Settings AND the
client's own, and only covers emails prepared after both were turned on. An email's wait restarts
when its text is refreshed or edited (wait_from), so nobody's new text goes out unread.
"""

import sqlalchemy as sa

from alembic import op

revision = "0058"
down_revision = "0057"


def upgrade() -> None:
    since = sa.DateTime(timezone=True)
    op.add_column("organizations", sa.Column("auto_send_billing_since", since))
    op.add_column("settings", sa.Column("auto_send_billing_since", since))
    op.add_column(
        "settings",
        sa.Column("auto_send_delay_hours", sa.Integer, nullable=False, server_default="24"),
    )
    op.create_check_constraint(
        "ck_settings_auto_send_delay", "settings", "auto_send_delay_hours BETWEEN 1 AND 168"
    )
    op.add_column("billing_notices", sa.Column("wait_from", since))


def downgrade() -> None:
    op.drop_column("billing_notices", "wait_from")
    op.drop_constraint("ck_settings_auto_send_delay", "settings")
    op.drop_column("settings", "auto_send_delay_hours")
    op.drop_column("settings", "auto_send_billing_since")
    op.drop_column("organizations", "auto_send_billing_since")
