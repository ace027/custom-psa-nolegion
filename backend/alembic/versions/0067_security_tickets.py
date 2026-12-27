"""Tickets made from security findings

Revision ID: 0067
Revises: 0066

One row per ticket that was made from a finding (a check that a device fails). cleared_at is set
once a new measurement shows the problem is gone. Whether a finding has an open ticket is read from
the ticket's own status. Tickets get the source "security".
"""

import sqlalchemy as sa

from alembic import op

revision = "0067"
down_revision = "0066"
APP_ROLE = "psa_app"
OLD_SOURCES = "source IN ('manual','email','portal','rmm','api','rule','project')"
NEW_SOURCES = OLD_SOURCES[:-1] + ",'security')"


def upgrade() -> None:
    op.drop_constraint("ck_tickets_source", "tickets", type_="check")
    op.create_check_constraint("ck_tickets_source", "tickets", NEW_SOURCES)
    op.create_table(
        "security_tickets",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("asset_id", sa.BigInteger, nullable=False),
        sa.Column("check_key", sa.String(40), nullable=False),
        sa.Column("ticket_id", sa.BigInteger, nullable=False, unique=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("cleared_at", sa.DateTime(timezone=True)),
        sa.ForeignKeyConstraint(
            ["asset_id", "organization_id"],
            ["assets.id", "assets.organization_id"],
            name="fk_security_tickets_asset_org",
        ),
        sa.ForeignKeyConstraint(
            ["ticket_id", "organization_id"],
            ["tickets.id", "tickets.organization_id"],
            name="fk_security_tickets_ticket_org",
        ),
    )
    op.create_index("ix_security_tickets_finding", "security_tickets", ["asset_id", "check_key"])
    op.create_index("ix_security_tickets_org", "security_tickets", ["organization_id"])
    op.execute("ALTER TABLE security_tickets ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE security_tickets FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON security_tickets "
        "USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON security_tickets TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("security_tickets")
    op.drop_constraint("ck_tickets_source", "tickets", type_="check")
    op.execute("UPDATE tickets SET source = 'manual' WHERE source = 'security'")
    op.create_check_constraint("ck_tickets_source", "tickets", OLD_SOURCES)
