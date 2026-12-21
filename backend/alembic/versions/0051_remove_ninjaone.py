"""Remove NinjaOne: delete its integrations and narrow the kind constraint to hudu and rmm

Assets reported only by NinjaOne are retired (retired_at set), not deleted.

Revision ID: 0051
Revises: 0050
"""

from alembic import op

revision = "0051"
down_revision = "0050"

# Tables that reference integrations without ON DELETE CASCADE.
_DEPENDENTS = ("asset_sources", "integration_client_maps", "sync_runs", "rmm_alerts")


def upgrade() -> None:
    # Assets whose only source is a NinjaOne integration would otherwise stay active forever
    # (no integration is left to retire them), so retire them; assets stay, never deleted.
    op.execute(
        "UPDATE assets SET retired_at = now() WHERE retired_at IS NULL"
        " AND id IN (SELECT s.asset_id FROM asset_sources s JOIN integrations i"
        " ON i.id = s.integration_id WHERE i.kind = 'ninjaone')"
        " AND id NOT IN (SELECT s.asset_id FROM asset_sources s JOIN integrations i"
        " ON i.id = s.integration_id WHERE i.kind <> 'ninjaone')"
    )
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
