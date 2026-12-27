"""Business hours per client

Revision ID: 0057
Revises: 0056

A client's hours are versioned: a change ends the row in force and adds a new one, and rows are
never deleted. A ticket keeps the row its SLA clock started on (tickets.business_hours_id), so
changing hours never moves a clock already running or a result already final. NULL means the
company hours in settings, which is what every existing ticket gets.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0057"
down_revision = "0056"
APP_ROLE = "psa_app"
NOW = sa.text("now()")
TABLE = "client_business_hours"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("timezone", sa.String(64), nullable=False),
        sa.Column("business_days", postgresql.ARRAY(sa.Integer), nullable=False),
        sa.Column("business_start_minute", sa.Integer, nullable=False),
        sa.Column("business_end_minute", sa.Integer, nullable=False),
        sa.Column("observe_holidays", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.Column("ended_by", sa.BigInteger, sa.ForeignKey("users.id")),
        sa.Column("ended_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "cardinality(business_days) > 0 AND business_days <@ ARRAY[0,1,2,3,4,5,6]",
            name="ck_client_business_hours_days",
        ),
        sa.CheckConstraint(
            "0 <= business_start_minute AND business_start_minute < business_end_minute "
            "AND business_end_minute <= 1440",
            name="ck_client_business_hours_minutes",
        ),
        sa.CheckConstraint(
            "(ended_at IS NULL) = (ended_by IS NULL)", name="ck_client_business_hours_ended"
        ),
        sa.UniqueConstraint("id", "organization_id", name="uq_client_business_hours_id_org"),
    )
    op.create_index(
        "uq_client_business_hours_live",
        TABLE,
        ["organization_id"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )
    op.execute(f"ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {TABLE} FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY org_scope ON {TABLE} "
        "USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON {TABLE} TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")
    op.add_column("tickets", sa.Column("business_hours_id", sa.BigInteger))
    op.create_foreign_key(
        "fk_tickets_business_hours_org",
        "tickets",
        TABLE,
        ["business_hours_id", "organization_id"],
        ["id", "organization_id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_tickets_business_hours_org", "tickets", type_="foreignkey")
    op.drop_column("tickets", "business_hours_id")
    op.drop_table(TABLE)
