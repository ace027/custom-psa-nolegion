"""Allow the custom 'rmm' integration kind

Revision ID: 0045
Revises: 0044
"""

from alembic import op

revision = "0045"
down_revision = "0044"


def upgrade() -> None:
    op.drop_constraint("ck_integrations_kind", "integrations", type_="check")
    op.create_check_constraint(
        "ck_integrations_kind", "integrations", "kind IN ('ninjaone','hudu','rmm')"
    )


def downgrade() -> None:
    # Fails while 'rmm' rows exist; nothing is deleted on purpose.
    op.drop_constraint("ck_integrations_kind", "integrations", type_="check")
    op.create_check_constraint("ck_integrations_kind", "integrations", "kind IN ('ninjaone','hudu')")
