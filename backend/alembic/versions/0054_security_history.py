"""Security posture history and accepted risks

Revision ID: 0054
Revises: 0053

Both tables are client-scoped with forced RLS. security_snapshots holds one row per client and day;
its counts are JSON so a new check needs no migration. risk_acceptances rows are never deleted:
ending one sets ended_at, and at most one per device and check is in force.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0054"
down_revision = "0053"
APP_ROLE = "psa_app"
NOW = sa.text("now()")


def _scope(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY org_scope ON {table} "
        "USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON {table} TO {APP_ROLE}")


def upgrade() -> None:
    op.create_table(
        "security_snapshots",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("day", sa.Date, nullable=False),
        sa.Column("counts", postgresql.JSONB, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.UniqueConstraint("organization_id", "day", name="uq_security_snapshots_org_day"),
    )
    op.create_table(
        "risk_acceptances",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("asset_id", sa.BigInteger, nullable=False),
        sa.Column("check_key", sa.String(40), nullable=False),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column("expires_on", sa.Date, nullable=False),
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.Column("ended_by", sa.BigInteger, sa.ForeignKey("users.id")),
        sa.Column("ended_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("btrim(reason) <> ''", name="ck_risk_acceptances_reason"),
        sa.CheckConstraint(
            "(ended_at IS NULL) = (ended_by IS NULL)", name="ck_risk_acceptances_ended"
        ),
        sa.ForeignKeyConstraint(
            ["asset_id", "organization_id"],
            ["assets.id", "assets.organization_id"],
            name="fk_risk_acceptances_asset_org",
        ),
    )
    op.create_index(
        "uq_risk_acceptances_live",
        "risk_acceptances",
        ["asset_id", "check_key"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )
    op.create_index("ix_risk_acceptances_org", "risk_acceptances", ["organization_id"])
    _scope("security_snapshots")
    _scope("risk_acceptances")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("risk_acceptances")
    op.drop_table("security_snapshots")
