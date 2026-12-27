"""Client portal: a security page, published per client and allowed per contact

Revision ID: 0065
Revises: 0064

Nobody can see it until an admin does both: the two new switches start off.
"""

import sqlalchemy as sa

from alembic import op

revision = "0065"
down_revision = "0064"

SWITCHES = (("organizations", "security_published"), ("contacts", "portal_security"))


def upgrade() -> None:
    for table, column in SWITCHES:
        op.add_column(
            table,
            sa.Column(column, sa.Boolean, nullable=False, server_default=sa.text("false")),
        )


def downgrade() -> None:
    for table, column in SWITCHES:
        op.drop_column(table, column)
