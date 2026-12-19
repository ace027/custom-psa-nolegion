"""Re-encrypt every stored vendor credential and delegated RMM token (user_rmm_tokens) with the
primary CREDENTIALS_KEY.

Rotation: put the NEW key first and the old one second in CREDENTIALS_KEY ("new,old"), restart,
run `python -m app.rekey`, then remove the old key. See docs/INTEGRATIONS.md.
"""

import sys

from cryptography.fernet import InvalidToken
from sqlalchemy import select

from app import crypto
from app import db as dbmod
from app.models import Integration, UserRmmToken


def main() -> int:
    n = 0
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        for i in db.scalars(select(Integration).where(Integration.credentials.is_not(None))):
            i.credentials = crypto.reencrypt(i.credentials)
            n += 1
        skipped = 0
        for t in db.scalars(select(UserRmmToken)):  # user_rmm_tokens.token_enc
            try:
                t.token_enc = crypto.reencrypt(t.token_enc)
            except InvalidToken:
                # already unusable (access_token() deletes it and asks the user to reconnect);
                # one corrupt row must not roll back every other technician's token
                skipped += 1
                continue
            n += 1
        db.commit()
    print(f"re-encrypted {n} credential set(s)")
    if skipped:
        print(f"skipped {skipped} undecryptable RMM token row(s); those users must reconnect")
    return 0


if __name__ == "__main__":
    sys.exit(main())
