"""Site surveys: email platform, printers, phone system, compliance needs, and photos

Revision ID: 0064
Revises: 0063

Existing surveys keep these empty. Photos freeze with the survey, like its devices.
"""

import sqlalchemy as sa

from alembic import op

revision = "0064"
down_revision = "0063"
APP_ROLE = "psa_app"


def upgrade() -> None:
    op.add_column("site_surveys", sa.Column("email_platform", sa.String(100)))
    op.add_column("site_surveys", sa.Column("printer_count", sa.Integer))
    op.add_column("site_surveys", sa.Column("phone_system", sa.String(200)))
    op.add_column("site_surveys", sa.Column("compliance_needs", sa.Text))
    op.create_check_constraint("ck_surveys_printers", "site_surveys", "printer_count >= 0")
    op.create_table(
        "survey_photos",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("survey_id", sa.BigInteger, sa.ForeignKey("site_surveys.id"), nullable=False),
        sa.Column(
            "organization_id", sa.BigInteger, sa.ForeignKey("organizations.id"), nullable=False
        ),
        sa.Column("caption", sa.String(200)),
        sa.Column("data", sa.LargeBinary, nullable=False),  # JPEG, scaled down
        sa.Column("width", sa.Integer, nullable=False),
        sa.Column("height", sa.Integer, nullable=False),
        sa.Column("created_by", sa.BigInteger, sa.ForeignKey("users.id")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_survey_photos_survey", "survey_photos", ["survey_id"])
    op.execute(
        "CREATE TRIGGER survey_photos_guard BEFORE INSERT OR UPDATE OR DELETE ON survey_photos "
        "FOR EACH ROW EXECUTE FUNCTION surveys_guard()"
    )
    op.execute("ALTER TABLE survey_photos ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE survey_photos FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY org_scope ON survey_photos USING (app_org_visible(organization_id)) "
        "WITH CHECK (app_org_visible(organization_id))"
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON survey_photos TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_table("survey_photos")
    op.drop_constraint("ck_surveys_printers", "site_surveys")
    for column in ("compliance_needs", "phone_system", "printer_count", "email_platform"):
        op.drop_column("site_surveys", column)
