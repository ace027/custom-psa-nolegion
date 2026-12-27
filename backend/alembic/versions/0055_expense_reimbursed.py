"""Expenses: record when a person was paid back

Revision ID: 0055
Revises: 0054

Adds nullable columns only; every existing expense starts as not reimbursed.
"""

import sqlalchemy as sa

from alembic import op

revision = "0055"
down_revision = "0054"


def upgrade() -> None:
    op.add_column("expenses", sa.Column("reimbursed_on", sa.Date))
    op.add_column("expenses", sa.Column("reimbursed_at", sa.DateTime(timezone=True)))
    op.add_column("expenses", sa.Column("reimbursed_by", sa.BigInteger, sa.ForeignKey("users.id")))
    op.add_column("expenses", sa.Column("reimbursement_reference", sa.String(100)))
    op.create_check_constraint(
        "ck_expenses_reimbursed",
        "expenses",
        "(reimbursed_on IS NULL AND reimbursed_at IS NULL AND reimbursed_by IS NULL"
        " AND reimbursement_reference IS NULL)"
        " OR (reimbursed_on IS NOT NULL AND reimbursed_at IS NOT NULL"
        " AND reimbursed_by IS NOT NULL AND reimbursable AND voided_at IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_expenses_reimbursed", "expenses")
    for name in ("reimbursement_reference", "reimbursed_by", "reimbursed_at", "reimbursed_on"):
        op.drop_column("expenses", name)
