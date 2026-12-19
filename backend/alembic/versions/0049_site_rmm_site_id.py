"""RMM site id on sites: sites.rmm_site_id

Revision ID: 0049
Revises: 0048

Nullable UUID, unique, filled by the rmm_push 'site' job from the RMM's put_site response.
No RLS or grant changes: sites keeps its policies, and psa_app's table-level
SELECT, INSERT, UPDATE grant (0001) covers the new column.
"""

import sqlalchemy as sa

from alembic import op

revision = "0049"
down_revision = "0048"


def upgrade() -> None:
    op.add_column("sites", sa.Column("rmm_site_id", sa.UUID))
    op.create_unique_constraint("uq_sites_rmm_site_id", "sites", ["rmm_site_id"])


def downgrade() -> None:
    op.drop_constraint("uq_sites_rmm_site_id", "sites", type_="unique")
    op.drop_column("sites", "rmm_site_id")
