"""Print a one-time client-portal sign-in token for a contact. For the throwaway e2e stack only.

    python -m app.dev_portal_link EMAIL [--devices]

Refuses unless ENVIRONMENT=development and DEV_LOGIN_ENABLED=true. It turns the portal on and
gives the contact portal access (with --devices, also the devices page), writing as the owner
role from MIGRATION_DATABASE_URL, so never point it at a real database."""

import argparse
import os
import sys

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.auth import portal_sessions
from app.config import get_settings
from app.models import Contact, Organization, Settings


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="app.dev_portal_link")
    parser.add_argument("email")
    parser.add_argument("--devices", action="store_true")
    args = parser.parse_args(argv)

    settings = get_settings()
    if settings.environment != "development" or not settings.dev_login_enabled:
        print("refused: needs ENVIRONMENT=development and DEV_LOGIN_ENABLED=true", file=sys.stderr)
        return 2

    engine = create_engine(os.environ["MIGRATION_DATABASE_URL"])
    try:
        with Session(engine) as db:
            contacts = (
                db.execute(
                    select(Contact).where(
                        func.lower(Contact.email) == args.email.strip().lower(),
                        Contact.archived_at.is_(None),
                    )
                )
                .scalars()
                .all()
            )
            if len(contacts) != 1:
                print(
                    f"expected one contact for {args.email}, found {len(contacts)}", file=sys.stderr
                )
                return 2
            contact = contacts[0]
            db.get(Settings, 1).portal_enabled = True
            contact.portal_access = True
            if args.devices:
                db.get(Organization, contact.organization_id).assets_published = True
                contact.portal_assets = True
            token = portal_sessions.issue_link_token(db, contact, None)
            db.commit()
    finally:
        engine.dispose()
    print(token)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
