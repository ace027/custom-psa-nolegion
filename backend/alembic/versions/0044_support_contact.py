"""Support contact (email, phone) shown to clients on the portal

Revision ID: 0044
Revises: 0043

Two nullable columns on the single-row settings table; its grants are table-level, so none needed.
"""

import sqlalchemy as sa

from alembic import op

revision = "0044"
down_revision = "0043"


def upgrade() -> None:
    op.add_column("settings", sa.Column("support_email", sa.String(254)))
    op.add_column("settings", sa.Column("support_phone", sa.String(50)))


def downgrade() -> None:
    op.drop_column("settings", "support_phone")
    op.drop_column("settings", "support_email")
