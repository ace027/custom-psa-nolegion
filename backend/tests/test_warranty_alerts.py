"""Warranty-expiry emails to staff: off by default, once per device and lead time."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from app import warranty_alerts, worker
from app.billing import today
from app.db import new_session, set_org_scope
from app.deps import Ctx
from app.scope import Scope


@pytest.fixture
def scan():
    """scan(days_from_now) -> devices announced, as the worker would on that day."""

    def _scan(later=0):
        with new_session() as db:
            set_org_scope(db, "all")
            ctx = Ctx(db=db, user=None, scope=Scope.all())
            n = warranty_alerts.scan(ctx, today(ctx) + timedelta(days=later))
            db.commit()
            return n

    return _scan


@pytest.fixture
def on(admin):
    r = admin.patch("/api/v1/settings", json={"warranty_alert_email": "assets@msp.example"})
    assert r.status_code == 200


@pytest.fixture
def device(owner):
    with new_session() as db:
        set_org_scope(db, "all")
        base = today(Ctx(db=db, user=None, scope=Scope.all()))

    def _device(org, name, days, **cols):
        cols = {"organization_id": org, "kind": "computer", "name": name, **cols}
        cols["warranty_end"] = None if days is None else base + timedelta(days=days)
        names, values = ", ".join(cols), ", ".join(f":{c}" for c in cols)
        return owner.execute(
            text(f"INSERT INTO assets ({names}) VALUES ({values}) RETURNING id"), cols
        ).scalar_one()

    return _device


def emails(owner):
    return owner.execute(
        text("SELECT * FROM email_messages WHERE subject LIKE 'PSA: %ending soon' ORDER BY id")
    ).fetchall()


def test_off_by_default_and_silent_without_a_mailbox(admin, make_org, device, scan, owner):
    device(make_org("Acme")["id"], "PC-1", 20)
    s = admin.get("/api/v1/settings").json()
    assert s["warranty_alert_email"] is None and s["warranty_alert_days"] == [90, 30]
    assert scan() == 0
    admin.patch("/api/v1/settings", json={"warranty_alert_email": "assets@msp.example"})
    assert scan() == 0  # no mailbox: nothing sent, and nothing marked as announced
    assert emails(owner) == []
    assert owner.execute(text("SELECT count(*) FROM warranty_alerts")).scalar_one() == 0


def test_one_email_lists_what_is_due_across_clients(make_org, device, scan, owner, on, mail_ready):
    a, b = make_org("Acme")["id"], make_org("Birch")["id"]
    device(a, "PC-SOON", 20, manufacturer="Dell", model="7440")
    device(b, "SRV-90", 80)
    device(a, "PC-LATER", 200)
    device(a, "PC-EXPIRED", -1)
    device(a, "PC-UNKNOWN", None)
    device(a, "PC-RETIRED", 20, retired_at="2026-01-01")
    assert scan() == 2
    [m] = emails(owner)
    assert m.subject == "PSA: 2 warranties ending soon" and m.to_emails == ["assets@msp.example"]
    assert m.auto_generated and m.send_status == "pending" and m.organization_id is None
    assert "- Acme: PC-SOON (Dell 7440), ends " in m.body_text and "(in 20 days)" in m.body_text
    assert "- Birch: SRV-90, ends " in m.body_text and "/reports/warranty" in m.body_text
    for name in ("PC-LATER", "PC-EXPIRED", "PC-UNKNOWN", "PC-RETIRED"):
        assert name not in m.body_text
    assert scan() == 0 and len(emails(owner)) == 1


def test_each_lead_time_once_and_an_extended_warranty_starts_over(
    admin, make_org, device, scan, owner, on, mail_ready
):
    pc = device(make_org("Acme")["id"], "PC-1", 85)
    assert [scan(0), scan(1), scan(54), scan(55), scan(56), scan(85)] == [1, 0, 0, 1, 0, 0]
    # a longer lead time added after the closest one was announced does not repeat it
    days = {"warranty_alert_days": [180, 90, 30]}
    assert admin.patch("/api/v1/settings", json=days).status_code == 200
    assert scan(56) == 0
    # a tech corrects the date: the new end date is announced in its own right
    end = owner.execute(text("SELECT warranty_end FROM assets")).scalar_one()
    r = admin.put(
        f"/api/v1/assets/{pc}/overrides/warranty_end",
        json={"value": (end + timedelta(days=30)).isoformat(), "reason": "extended"},
    )
    assert r.status_code == 200
    assert [scan(56), scan(56)] == [1, 0]


def test_a_long_list_is_cut_short(make_org, device, scan, owner, on, mail_ready):
    org = make_org("Acme")["id"]
    for i in range(warranty_alerts.LISTED + 3):
        device(org, f"PC-{i}", 10)
    assert scan() == warranty_alerts.LISTED + 3
    [m] = emails(owner)
    assert m.body_text.count("- Acme:") == warranty_alerts.LISTED and "and 3 more" in m.body_text


def test_settings_validation(admin, login):
    for bad in ([], [0], [366], [30, 30], [1, 2, 3, 4, 5, 6]):
        r = admin.patch("/api/v1/settings", json={"warranty_alert_days": bad})
        assert r.status_code == 422
    assert admin.patch("/api/v1/settings", json={"warranty_alert_email": "nope"}).status_code == 422
    r = login("tech").patch("/api/v1/settings", json={"warranty_alert_email": "a@b.example"})
    assert r.status_code == 403


def test_worker_job_runs_at_most_hourly(monkeypatch):
    calls = []
    monkeypatch.setattr(warranty_alerts, "scan", lambda ctx, on: calls.append(on) or 0)
    monkeypatch.setattr(worker, "_last_warranty", None)
    worker.warranty_jobs()
    worker.warranty_jobs()
    assert len(calls) == 1


def test_rows_are_scoped_append_only_and_tied_to_their_client(
    make_org, device, scan, owner, on, mail_ready
):
    a, b = make_org("Acme")["id"], make_org("Birch")["id"]
    pc = device(a, "PC-1", 20)
    scan()
    with new_session() as db:
        count = text("SELECT count(*) FROM warranty_alerts")
        assert db.execute(count).scalar_one() == 0
        set_org_scope(db, str(b))
        assert db.execute(count).scalar_one() == 0
        set_org_scope(db, str(a))
        assert db.execute(count).scalar_one() == 1
        with pytest.raises(Exception, match="permission denied"):
            db.execute(text("DELETE FROM warranty_alerts"))
    with pytest.raises(Exception, match="fk_warranty_alerts_asset_org"):
        owner.execute(
            text(
                "INSERT INTO warranty_alerts (organization_id, asset_id, warranty_end, lead_days, "
                "email_message_id) SELECT :b, :p, '2027-01-01', 30, id FROM email_messages LIMIT 1"
            ),
            {"b": b, "p": pc},
        )
