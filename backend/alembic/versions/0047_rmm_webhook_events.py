"""RMM webhook replay protection: rmm_webhook_events

Revision ID: 0047
Revises: 0046

Staff-internal (like rmm_push_jobs): no organization_id and no RLS. One row per received event id
per integration; psa_app gets SELECT, INSERT, UPDATE and DELETE (the worker prunes rows
older than 7 days).
"""

import sqlalchemy as sa

from alembic import op

revision = "0047"
down_revision = "0046"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "rmm_webhook_events",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "integration_id",
            sa.BigInteger,
            sa.ForeignKey("integrations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("event_id", sa.Text, nullable=False),
        sa.Column("event_type", sa.Text, nullable=False),
        sa.Column(
            "received_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")
        ),
        sa.UniqueConstraint("integration_id", "event_id", name="uq_rmm_webhook_events_event"),
    )
    op.create_index("ix_rmm_webhook_events_received_at", "rmm_webhook_events", ["received_at"])
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON rmm_webhook_events TO {APP_ROLE}")
    op.execute(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("rmm_webhook_events")
