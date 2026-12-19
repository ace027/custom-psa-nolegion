"""Signed ticket.requested events open [RMM] tickets; the worker re-check clears them."""

import time
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import db as dbmod
from app import rmm_webhooks
from app.deps import Ctx
from app.integrations import registry
from app.integrations.base import VendorError
from app.main import app
from app.models import Integration
from app.scope import Scope
from tests.conftest import RouteRecorder
from tests.test_rmm_device_sync import connect_rmm, link, rmm_dev
from tests.test_rmm_webhooks import SECRET, post, sign
from tests.vendorfakes import run_sync, vendors  # noqa: F401

DEV = "aaaaaaaa-0000-0000-0000-0000000000d1"
OFFLINE = "2026-01-01T10:00:00+00:00"


class FakeDevices:
    def __init__(self):
        self.device: dict | None = {"id": DEV, "offline_since": OFFLINE}
        self.error: Exception | None = None

    def get_device(self, device_id):
        if self.error:
            raise self.error
        return self.device


def body(msg_id="evt_1", type_="ticket.requested", url=f"/api/v1/devices/{DEV}"):
    import json

    return json.dumps({"id": msg_id, "type": type_, "data": {"id": DEV, "url": url}}).encode()


def deliver(hook, iid, msg_id="evt_1", **kw):
    raw = body(msg_id, **kw)
    ts = int(time.time())
    headers = {
        "webhook-id": msg_id,
        "webhook-timestamp": str(ts),
        "webhook-signature": sign(SECRET, msg_id, ts, raw),
        "content-type": "application/json",
    }
    return post(hook, iid, headers, raw)


@pytest.fixture
def hook():
    return TestClient(RouteRecorder(app))


@pytest.fixture
def env(admin, make_org, vendors, owner, monkeypatch):  # noqa: F811
    org = make_org("Acme Corp")
    link(owner, org)
    i = connect_rmm(admin, vendors, [rmm_dev(DEV, "PC-1")])
    run_sync(i["id"])
    r = admin.post(f"/api/v1/integrations/{i['id']}/rmm-webhook-secret", json={"secret": SECRET})
    assert r.status_code == 204, r.text
    r = admin.patch(f"/api/v1/integrations/{i['id']}", json={"config": configured()})
    assert r.status_code == 200, r.text
    fake = FakeDevices()
    monkeypatch.setattr(registry, "build_adapter", lambda integration: fake)
    fake.iid = i["id"]
    return fake


def configured(**extra):
    return {"app_id_uri": "api://custom-rmm", "alerts_enabled": True, **extra}


def tickets(owner):
    return owner.execute(text("SELECT subject, source, status FROM tickets ORDER BY id")).all()


def alerts(owner):
    return owner.execute(text("SELECT state, occurrences FROM rmm_alerts ORDER BY id")).all()


def recheck(iid, now):
    from app.rmm_webhooks import recheck_due

    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        recheck_due(Ctx(db=db, user=None, scope=Scope.all()), now)
        db.commit()
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        i = db.get(Integration, iid)
        return i.alerts_last_error, i.config


def test_offline_device_opens_one_ticket_and_a_new_event_repeats(hook, env, owner):
    r = deliver(hook, env.iid)
    assert r.status_code == 200 and r.json() == {"status": "ok"}
    t = tickets(owner)
    assert len(t) == 1 and t[0][0].startswith("[RMM] PC-1:") and t[0][1] == "rmm"
    assert alerts(owner) == [("open", 1)]
    events = owner.execute(text("SELECT count(*) FROM audit_log WHERE action LIKE 'rmm_alert.%'"))
    assert events.scalar() >= 1
    assert deliver(hook, env.iid, "evt_2").json() == {"status": "ok"}
    assert len(tickets(owner)) == 1 and alerts(owner) == [("open", 2)]
    assert deliver(hook, env.iid, "evt_2").json() == {"status": "duplicate"}


@pytest.mark.parametrize(
    "kw",
    [
        {"type_": "device.offline"},
        {"url": "/api/v1/devices/" + DEV + "/actions/5"},
        {"url": "/api/v1/other/" + DEV},
    ],
)
def test_other_events_are_ignored(hook, env, owner, kw):
    assert deliver(hook, env.iid, **kw).json() == {"status": "ignored"}
    assert tickets(owner) == []


def test_device_back_online_or_unknown_is_ignored(hook, env, owner):
    env.device = {"id": DEV, "offline_since": None}
    assert deliver(hook, env.iid).json() == {"status": "ignored"}
    env.device = None
    assert deliver(hook, env.iid, "evt_2").json() == {"status": "ignored"}
    assert tickets(owner) == []


def test_alerts_disabled_makes_no_ticket(hook, env, admin, owner):
    admin.patch(
        f"/api/v1/integrations/{env.iid}", json={"config": configured(alerts_enabled=False)}
    )
    assert deliver(hook, env.iid).json() == {"status": "ignored"}
    assert tickets(owner) == []


def test_rmm_failure_is_503_and_redelivery_works(hook, env, owner):
    env.error = VendorError("RMM down")
    assert deliver(hook, env.iid).status_code == 503
    assert owner.execute(text("SELECT count(*) FROM rmm_webhook_events")).scalar() == 0
    env.error = None
    assert deliver(hook, env.iid).json() == {"status": "ok"}


def test_recheck_clears_the_alert_and_resolves_the_ticket(hook, env, owner):
    deliver(hook, env.iid)
    now = datetime.now(UTC) + timedelta(minutes=10)
    env.device = {"id": DEV, "offline_since": None}
    err, config = recheck(env.iid, now)
    assert err is None and "rmm_alerts_checked_at" in config
    assert alerts(owner) == [("cleared", 1)]
    assert tickets(owner)[0][2] == "resolved"
    n = owner.execute(text("SELECT count(*) FROM audit_log WHERE action = 'rmm_alert.cleared'"))
    assert n.scalar() == 1


def test_recheck_clears_when_the_device_is_gone_and_waits_for_the_interval(hook, env, owner):
    deliver(hook, env.iid)
    now = datetime.now(UTC) + timedelta(minutes=10)
    env.device = {"id": DEV, "offline_since": OFFLINE}
    recheck(env.iid, now)
    env.device = None
    recheck(env.iid, now + timedelta(minutes=1))  # checked a minute ago: not due
    assert alerts(owner) == [("open", 1)]
    recheck(env.iid, now + timedelta(minutes=6))
    assert alerts(owner) == [("cleared", 1)]


def test_recheck_vendor_error_leaves_the_alert_open(hook, env, owner):
    deliver(hook, env.iid)
    env.error = VendorError("RMM down")
    err, config = recheck(env.iid, datetime.now(UTC) + timedelta(minutes=10))
    assert err == "RMM down" and "rmm_alerts_checked_at" not in config
    assert alerts(owner) == [("open", 1)]


def test_alert_settings_save_for_rmm(admin, env):
    r = admin.patch(
        f"/api/v1/integrations/{env.iid}",
        json={"config": configured(alert_min_severity="MAJOR", alert_clear_rule="note_only")},
    )
    assert r.status_code == 200 and r.json()["config"]["alert_clear_rule"] == "note_only"
    bad = admin.patch(
        f"/api/v1/integrations/{env.iid}", json={"config": configured(alert_clear_rule="x")}
    )
    assert bad.status_code == 409 or bad.status_code == 422
    assert rmm_webhooks.DEVICE_PATH.match(f"/api/v1/devices/{DEV}")
