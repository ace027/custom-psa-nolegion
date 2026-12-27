"""Inbound mail the worker could not process: inbound_mail_failures

Revision ID: 0052
Revises: 0051

New table only; no existing data changes. One row per mailbox message that failed, so the worker
can stop retrying it and an admin can see it. A message that failed was never matched to a client,
so there is no organization_id (and no RLS): only admins (config:manage) read it.
"""

import sqlalchemy as sa

from alembic import op

revision = "0052"
down_revision = "0051"
APP_ROLE = "psa_app"
STATUSES = "'retrying','quarantined','retry_requested','ingested','dismissed'"


def upgrade() -> None:
    now = sa.text("now()")
    op.create_table(
        "inbound_mail_failures",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("graph_message_id", sa.Text, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="retrying"),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("error", sa.Text, nullable=False),
        sa.Column("from_email", sa.String(320)),
        sa.Column("subject", sa.String(998)),
        sa.Column("received_at", sa.DateTime(timezone=True)),
        sa.Column(
            "first_failed_at", sa.DateTime(timezone=True), server_default=now, nullable=False
        ),
        sa.Column("last_failed_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.UniqueConstraint("graph_message_id", name="uq_inbound_mail_failures_message"),
        sa.CheckConstraint(f"status IN ({STATUSES})", name="ck_inbound_mail_failures_status"),
    )
    op.create_index("ix_inbound_mail_failures_status", "inbound_mail_failures", ["status"])
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON inbound_mail_failures TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("inbound_mail_failures")
