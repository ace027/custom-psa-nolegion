import pytest
from sqlalchemy import text

from app import dev_portal_link
from app.auth import portal_sessions
from app.config import get_settings
from app.db import new_session


@pytest.fixture
def env(monkeypatch):
    def _set(environment="development", dev_login="true"):
        monkeypatch.setenv("ENVIRONMENT", environment)
        monkeypatch.setenv("DEV_LOGIN_ENABLED", dev_login)
        get_settings.cache_clear()

    yield _set
    monkeypatch.undo()
    get_settings.cache_clear()


def tokens(owner):
    return owner.execute(text("SELECT count(*) FROM portal_login_tokens")).scalar_one()


def portal_enabled(owner):
    return owner.execute(text("SELECT portal_enabled FROM settings")).scalar_one()


def test_refused_outside_development(org_ctx, owner, env, capsys):
    env(environment="production")
    assert dev_portal_link.main(["pat@acme.com"]) == 2
    assert capsys.readouterr().out == ""
    assert tokens(owner) == 0
    assert portal_enabled(owner) is False


def test_refused_with_dev_login_off(org_ctx, owner, env, capsys):
    env(dev_login="false")
    assert dev_portal_link.main(["pat@acme.com"]) == 2
    assert capsys.readouterr().out == ""
    assert tokens(owner) == 0
    assert portal_enabled(owner) is False


def test_unknown_email_returns_2(org_ctx, owner, env, capsys):
    env()
    assert dev_portal_link.main(["nobody@acme.com"]) == 2
    assert capsys.readouterr().out == ""
    assert tokens(owner) == 0
    assert portal_enabled(owner) is False


def test_archived_contact_returns_2(org_ctx, owner, env, capsys):
    env()
    owner.execute(text("UPDATE contacts SET archived_at = now()"))
    assert dev_portal_link.main(["pat@acme.com"]) == 2
    assert capsys.readouterr().out == ""
    assert tokens(owner) == 0
    assert portal_enabled(owner) is False


def test_without_devices_leaves_assets_off(org_ctx, owner, env, capsys):
    env()
    assert dev_portal_link.main(["pat@acme.com"]) == 0
    assert capsys.readouterr().out.strip()
    assert portal_enabled(owner) is True
    assert owner.execute(text("SELECT assets_published FROM organizations")).scalar_one() is False
    assert owner.execute(text("SELECT portal_assets FROM contacts")).scalar_one() is False


def test_token_redeems_and_turns_the_portal_on(org_ctx, owner, env, capsys):
    env()
    assert dev_portal_link.main(["PAT@acme.com", "--devices"]) == 0
    token = capsys.readouterr().out.strip()
    assert owner.execute(text("SELECT portal_enabled FROM settings")).scalar_one() is True
    assert owner.execute(text("SELECT assets_published FROM organizations")).scalar_one() is True
    db = new_session()
    try:
        db.execute(text("SELECT set_config('app.org_scope', 'all', true)"))
        redeemed = portal_sessions.consume_link_token(db, token)
        assert redeemed is not None
        assert redeemed.contact.email == "pat@acme.com"
        assert redeemed.contact.portal_access and redeemed.contact.portal_assets
    finally:
        db.rollback()
        db.close()
