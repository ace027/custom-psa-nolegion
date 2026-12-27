"""Invoice number format and company logo

Revision ID: 0060
Revises: 0059

The format starts as the fixed one used so far, so numbering does not change. A finalized invoice
keeps the logo it was issued with; existing invoices have none.
"""

import sqlalchemy as sa

from alembic import op

revision = "0060"
down_revision = "0059"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "company_logos",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("data", sa.LargeBinary, nullable=False),
        sa.Column("width", sa.Integer, nullable=False),
        sa.Column("height", sa.Integer, nullable=False),
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.execute(f"GRANT SELECT, INSERT ON company_logos TO {APP_ROLE}")  # append-only
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")
    logo = sa.ForeignKey("company_logos.id")
    op.add_column("settings", sa.Column("logo_id", sa.BigInteger, logo))
    logo = sa.ForeignKey("company_logos.id")
    op.add_column("invoices", sa.Column("seller_logo_id", sa.BigInteger, logo))
    op.add_column(
        "settings",
        sa.Column(
            "invoice_number_format",
            sa.String(40),
            nullable=False,
            server_default="INV-{YYYY}-{NNNN}",
        ),
    )


def downgrade() -> None:
    op.drop_column("settings", "invoice_number_format")
    op.drop_column("invoices", "seller_logo_id")
    op.drop_column("settings", "logo_id")
    op.drop_table("company_logos")
