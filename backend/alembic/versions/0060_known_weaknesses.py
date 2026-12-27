"""Copy of the public list of weaknesses that attackers are known to use

Revision ID: 0060
Revises: 0057

One row per entry of the CISA Known Exploited Vulnerabilities catalogue. Public reference data,
the same for every client, so it has no organization and no row-level security.
"""

import sqlalchemy as sa

from alembic import op

revision = "0060"
down_revision = "0057"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "known_weaknesses",
        sa.Column("cve_id", sa.String(20), primary_key=True),
        sa.Column("vendor", sa.Text, nullable=False),
        sa.Column("product", sa.Text, nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("added_on", sa.Date, nullable=False),
        sa.Column("ransomware", sa.Boolean, nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON known_weaknesses TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("known_weaknesses")
