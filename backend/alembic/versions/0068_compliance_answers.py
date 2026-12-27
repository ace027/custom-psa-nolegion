"""Self-assessment against a set of security requirements

Revision ID: 0068
Revises: 0067

One row per client and requirement that somebody has answered; no row means not assessed. The
requirements themselves are in app/compliance_controls.py. Earlier answers are in the audit log.
"""

import sqlalchemy as sa

from alembic import op

revision = "0068"
down_revision = "0067"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "compliance_answers",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("framework", sa.String(40), nullable=False),
        sa.Column("control", sa.String(20), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("owner", sa.String(200), nullable=False, server_default=""),
        sa.Column("note", sa.Text, nullable=False, server_default=""),
        sa.Column("evidence", sa.Text, nullable=False, server_default=""),
        sa.Column("answered_by", sa.BigInteger, sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "answered_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint(
            "organization_id", "framework", "control", name="uq_compliance_answers_control"
        ),
        sa.CheckConstraint(
            "status IN ('met','partly','not_met','not_applicable')",
            name="ck_compliance_answers_status",
        ),
    )
    op.execute("ALTER TABLE compliance_answers ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE compliance_answers FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON compliance_answers "
        "USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON compliance_answers TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("compliance_answers")
