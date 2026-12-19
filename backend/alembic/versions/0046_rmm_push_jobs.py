"""RMM push outbox: rmm_push_jobs

Revision ID: 0046
Revises: 0045

Staff-internal (like webhook_deliveries): no organization_id and no RLS. psa_app gets
SELECT, INSERT, UPDATE only.
"""

import sqlalchemy as sa

from alembic import op

revision = "0046"
down_revision = "0045"
APP_ROLE = "psa_app"
NOW = sa.text("now()")


def upgrade() -> None:
    op.create_table(
        "rmm_push_jobs",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "integration_id",
            sa.BigInteger,
            sa.ForeignKey("integrations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("key", sa.String(64), nullable=False),
        sa.Column("status", sa.String(8), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.Column("last_error", sa.String(500)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.UniqueConstraint("integration_id", "kind", "key", name="uq_rmm_push_jobs_key"),
        sa.CheckConstraint(
            "kind IN ('client','site','offboard','technician')", name="ck_rmm_push_jobs_kind"
        ),
        sa.CheckConstraint("status IN ('pending','done','failed')", name="ck_rmm_push_jobs_status"),
    )
    op.create_index("ix_rmm_push_jobs_due", "rmm_push_jobs", ["status", "next_attempt_at"])
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON rmm_push_jobs TO {APP_ROLE}")
    op.execute(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("rmm_push_jobs")
