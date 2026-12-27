"""Clients: a second sales tax rate, for products

Revision ID: 0062
Revises: 0061

NULL means products are taxed at the client's one rate, as before, so no client changes.
"""

import sqlalchemy as sa

from alembic import op

revision = "0062"
down_revision = "0061"


def upgrade() -> None:
    op.add_column("organizations", sa.Column("product_tax_rate_bp", sa.Integer))
    op.create_check_constraint(
        "ck_organizations_product_tax_rate",
        "organizations",
        "product_tax_rate_bp BETWEEN 0 AND 10000",
    )


def downgrade() -> None:
    op.drop_constraint("ck_organizations_product_tax_rate", "organizations")
    op.drop_column("organizations", "product_tax_rate_bp")
