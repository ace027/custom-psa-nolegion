"""Per-technician delegated RMM tokens: user_rmm_tokens

Revision ID: 0048
Revises: 0047

Staff-internal (like rmm_webhook_events): no organization_id and no RLS. One row per user;
token_enc is Fernet ciphertext (app/crypto.py) of {refresh_token, access_token, expires_at}.
psa_app gets SELECT, INSERT, UPDATE and DELETE.
"""

import sqlalchemy as sa

from alembic import op

revision = "0048"
down_revision = "0047"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.create_table(
        "user_rmm_tokens",
        sa.Column(
            "user_id",
            sa.BigInteger,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "integration_id",
            sa.BigInteger,
            sa.ForeignKey("integrations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_enc", sa.Text, nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON user_rmm_tokens TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("user_rmm_tokens")
