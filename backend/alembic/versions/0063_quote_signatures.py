"""Quotes: a client contact can sign or decline a proposal in the portal

Revision ID: 0063
Revises: 0062

Nobody can sign until an admin allows it for a contact: the new contact flag starts off.
"""

import sqlalchemy as sa

from alembic import op

revision = "0063"
down_revision = "0062"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.add_column(
        "contacts",
        sa.Column("portal_quotes", sa.Boolean, nullable=False, server_default=sa.text("false")),
    )
    op.create_table(
        "quote_signatures",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("quote_id", sa.BigInteger, nullable=False, unique=True),
        sa.Column("contact_id", sa.BigInteger, sa.ForeignKey("contacts.id"), nullable=False),
        sa.Column("signer_name", sa.String(200), nullable=False),
        sa.Column("signer_title", sa.String(100)),
        sa.Column("signer_email", sa.String(320), nullable=False),
        sa.Column("consent_text", sa.Text, nullable=False),
        sa.Column("terms_sha256", sa.String(64), nullable=False),
        sa.Column("ip_address", sa.String(64)),
        sa.Column("user_agent", sa.String(400)),
        sa.Column("document", sa.LargeBinary, nullable=False),  # the signed PDF, as issued
        sa.Column("signed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["quote_id", "organization_id"],
            ["quotes.id", "quotes.organization_id"],
            name="fk_quote_signatures_quote_org",
        ),
    )
    op.create_index("ix_quote_signatures_org", "quote_signatures", ["organization_id"])
    op.execute("ALTER TABLE quote_signatures ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE quote_signatures FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON quote_signatures USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT ON quote_signatures TO {APP_ROLE}")  # never changed
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("quote_signatures")
    op.drop_column("contacts", "portal_quotes")
