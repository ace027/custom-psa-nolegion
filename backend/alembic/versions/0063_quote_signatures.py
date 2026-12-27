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

# 0009's guard, now also freezing the effective date of a sent quote: it is part of what is signed
GUARD = """
CREATE OR REPLACE FUNCTION quotes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'quotes are never deleted; cancel them instead';
  END IF;
  IF OLD.status IN ('accepted','declined','cancelled') THEN
    RAISE EXCEPTION 'a % quote is final', OLD.status;
  END IF;
  IF OLD.status = 'sent' THEN
    IF NEW.status NOT IN ('sent','accepted','declined','cancelled') THEN
      RAISE EXCEPTION 'a sent quote can only be accepted, declined or cancelled';
    END IF;
    IF (NEW.organization_id, NEW.survey_id, NEW.kind, NEW.agreement_id, NEW.version,
        NEW.replaces_quote_id, NEW.snapshot::text, NEW.base_cents, NEW.uplift_bp,
        NEW.computed_price_cents, NEW.final_price_cents, NEW.adjustment_reason,
        NEW.adjusted_by, NEW.term_months, NEW.valid_until, NEW.approved_by,
        NEW.approved_at, NEW.sent_at, NEW.sent_to{new})
       IS DISTINCT FROM
       (OLD.organization_id, OLD.survey_id, OLD.kind, OLD.agreement_id, OLD.version,
        OLD.replaces_quote_id, OLD.snapshot::text, OLD.base_cents, OLD.uplift_bp,
        OLD.computed_price_cents, OLD.final_price_cents, OLD.adjustment_reason,
        OLD.adjusted_by, OLD.term_months, OLD.valid_until, OLD.approved_by,
        OLD.approved_at, OLD.sent_at, OLD.sent_to{old}) THEN
      RAISE EXCEPTION 'a sent quote cannot be changed; revise it instead';
    END IF;
  END IF;
  RETURN NEW;
END $$
"""


def guard(*columns: str) -> str:
    new, old = ("".join(f", {row}.{c}" for c in columns) for row in ("NEW", "OLD"))
    return GUARD.replace("{new}", new).replace("{old}", old)


def upgrade() -> None:
    op.execute(guard("effective_date"))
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
        sa.Column("signed_terms", sa.Text, nullable=False),  # what terms_sha256 is the hash of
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
    op.execute(guard())
    op.drop_table("quote_signatures")
    op.drop_column("contacts", "portal_quotes")
