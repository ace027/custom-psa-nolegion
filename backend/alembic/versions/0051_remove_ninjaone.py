"""Remove NinjaOne: delete its integrations and narrow the kind constraint to hudu and rmm

Revision ID: 0051
Revises: 0050
"""

from alembic import op

revision = "0051"
down_revision = "0050"

# Tables that reference integrations without ON DELETE CASCADE.
_DEPENDENTS = ("asset_sources", "integration_client_maps", "sync_runs", "rmm_alerts")


def upgrade() -> None:
    for table in _DEPENDENTS:
        op.execute(
            f"DELETE FROM {table} WHERE integration_id IN "
            "(SELECT id FROM integrations WHERE kind = 'ninjaone')"
        )
    op.execute("DELETE FROM integrations WHERE kind = 'ninjaone'")
    op.drop_constraint("ck_integrations_kind", "integrations", type_="check")
    op.create_check_constraint("ck_integrations_kind", "integrations", "kind IN ('hudu','rmm')")


def downgrade() -> None:
    # The deleted NinjaOne rows are not restored.
    op.drop_constraint("ck_integrations_kind", "integrations", type_="check")
    op.create_check_constraint(
        "ck_integrations_kind", "integrations", "kind IN ('ninjaone','hudu','rmm')"
    )
