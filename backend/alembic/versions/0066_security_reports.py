"""Security reports: a client's security summary on one day, kept as the PDF that was made then

Revision ID: 0066
Revises: 0065
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "0066"
down_revision = "0065"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "security_reports",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        # The first day of the quarter the worker made it for; NULL = a person asked for it
        sa.Column("quarter", sa.Date),
        sa.Column("snapshot", JSONB, nullable=False),
        sa.Column("document", sa.LargeBinary, nullable=False),  # the PDF, as issued
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("organization_id", "quarter", name="uq_security_reports_org_quarter"),
    )
    op.execute("ALTER TABLE security_reports ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE security_reports FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON security_reports USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT ON security_reports TO {APP_ROLE}")  # never changed
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("security_reports")
