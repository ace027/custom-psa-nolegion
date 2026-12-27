"""Staff alerts: low satisfaction ratings and warranties about to end

Revision ID: 0056
Revises: 0055

Adds three settings columns and the warranty_alerts table; no existing data changes. Both alerts
are off until an address is set. warranty_alerts is client-scoped (organization_id, forced RLS);
its composite FK means a row can never point at another client's device.
"""

import sqlalchemy as sa

from alembic import op

revision = "0056"
down_revision = "0055"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.add_column("settings", sa.Column("csat_alert_email", sa.String(320)))
    op.add_column("settings", sa.Column("warranty_alert_email", sa.String(320)))
    op.add_column(
        "settings",
        sa.Column(
            "warranty_alert_days",
            sa.ARRAY(sa.Integer),
            nullable=False,
            server_default=sa.text("'{90,30}'::integer[]"),
        ),
    )
    op.create_table(
        "warranty_alerts",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("asset_id", sa.BigInteger, nullable=False),
        sa.Column("warranty_end", sa.Date, nullable=False),
        sa.Column("lead_days", sa.Integer, nullable=False),
        sa.Column(
            "email_message_id", sa.BigInteger, sa.ForeignKey("email_messages.id"), nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("lead_days > 0", name="ck_warranty_alerts_lead_days"),
        sa.ForeignKeyConstraint(
            ["asset_id", "organization_id"],
            ["assets.id", "assets.organization_id"],
            name="fk_warranty_alerts_asset_org",
        ),
        sa.UniqueConstraint(
            "asset_id", "warranty_end", "lead_days", name="uq_warranty_alerts_once"
        ),
    )
    op.execute("ALTER TABLE warranty_alerts ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE warranty_alerts FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON warranty_alerts USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT ON warranty_alerts TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("warranty_alerts")
    for column in ("warranty_alert_days", "warranty_alert_email", "csat_alert_email"):
        op.drop_column("settings", column)
