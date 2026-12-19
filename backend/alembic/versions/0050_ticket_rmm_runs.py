"""RMM action runs started from a ticket: ticket_rmm_runs

Revision ID: 0050
Revises: 0049

Client-scoped like ticket_links: organization_id with forced RLS (org_scope policy). The ticket
link is a composite FK on (id, organization_id) so a run can never point at another client's
ticket. cmd_id (the RMM's run id) is unique; time_entry_id is set once when the run finishes.
"""

import sqlalchemy as sa

from alembic import op

revision = "0050"
down_revision = "0049"
APP_ROLE = "psa_app"
STATUSES = "'queued','succeeded','failed','rolled_back','rejected','expired'"


def upgrade() -> None:
    op.create_table(
        "ticket_rmm_runs",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("ticket_id", sa.BigInteger, nullable=False),
        sa.Column("cmd_id", sa.Text, nullable=False),
        sa.Column("device_id", sa.Text, nullable=False),
        sa.Column("agent_id", sa.Text, nullable=False),
        sa.Column("definition_content_id", sa.Text, nullable=False),
        sa.Column("title", sa.Text, nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="queued"),
        sa.Column("reason", sa.Text),
        sa.Column("started_by", sa.BigInteger, sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("time_entry_id", sa.BigInteger, sa.ForeignKey("time_entries.id")),
        sa.UniqueConstraint("cmd_id", name="uq_ticket_rmm_runs_cmd_id"),
        sa.CheckConstraint(f"status IN ({STATUSES})", name="ck_ticket_rmm_runs_status"),
        sa.CheckConstraint(
            "(status = 'queued') = (finished_at IS NULL)", name="ck_ticket_rmm_runs_finished"
        ),
        sa.ForeignKeyConstraint(
            ["ticket_id", "organization_id"],
            ["tickets.id", "tickets.organization_id"],
            name="fk_ticket_rmm_runs_ticket_org",
        ),
    )
    op.create_index("ix_ticket_rmm_runs_org", "ticket_rmm_runs", ["organization_id"])
    op.create_index("ix_ticket_rmm_runs_ticket", "ticket_rmm_runs", ["ticket_id", "created_at"])
    op.execute("ALTER TABLE ticket_rmm_runs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE ticket_rmm_runs FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON ticket_rmm_runs USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    # runs are updated once when they finish; never deleted (they back an automation time entry)
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON ticket_rmm_runs TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("ticket_rmm_runs")
