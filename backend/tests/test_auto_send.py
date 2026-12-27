"""Automatic billing emails: off by default, two switches, a delay, and never a surprise."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from app import notices as nsvc
from app import worker
from tests.test_notices import notices, overdue, worker_sends
from tests.test_payments import final_invoice, pay


@pytest.fixture
def hours(monkeypatch):
    """Move the notice clock: hours(n) makes 'now' n hours later than the real time."""
    real = nsvc.now

    def _set(n: float):
        monkeypatch.setattr(nsvc, "now", lambda: real() + timedelta(hours=n))

    return _set


def master(admin, on=True, **kw):
    body = {"auto_send_billing_emails": on, **kw}
    assert admin.patch("/api/v1/settings", json=body).status_code == 200


def opt_in(biller, org, on=True):
    body = {"auto_send_billing_emails": on}
    r = biller.patch(f"/api/v1/organizations/{org}/billing", json=body)
    assert r.status_code == 200 and r.json()["auto_send_billing_emails"] is on


def reminder(biller):
    [n] = [n for n in notices(biller) if n["kind"] == "reminder"]
    return n


@pytest.fixture
def late(admin, biller, client_org, clock, mail_ready):
    """An overdue invoice; only reminders are prepared, so each test counts one email."""
    admin.patch("/api/v1/settings", json={"auto_prepare_statements": False})
    inv = overdue(biller, client_org, 12345)
    clock(3)
    return inv


def test_off_by_default_and_both_switches_are_needed(admin, biller, client_org, late, hours):
    s = admin.get("/api/v1/settings").json()
    assert s["auto_send_billing_emails"] is False and s["auto_send_delay_hours"] == 24
    worker.billing_jobs()
    hours(30)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    master(admin)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    master(admin, on=False)
    opt_in(biller, client_org)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending" and reminder(biller)["auto_send_at"] is None
    assert worker_sends().sent == []


def test_goes_out_once_after_the_delay(admin, biller, client_org, late, hours):
    master(admin, auto_send_delay_hours=5)
    opt_in(biller, client_org)
    worker.billing_jobs()
    n = reminder(biller)
    assert n["status"] == "pending" and n["auto_send_at"] and not n["auto_sent"]
    hours(4)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    hours(6)
    worker.billing_jobs()
    worker.billing_jobs()
    n = reminder(biller)
    assert (n["status"], n["auto_sent"], n["auto_send_at"]) == ("sent", True, None)
    [mail] = worker_sends().sent
    assert "pat@acme.com" in str(mail)
    entry = admin.get("/api/v1/audit", params={"action": "notice.send"}).json()["items"][0]
    assert entry["actor_id"] is None


def test_turning_it_on_never_releases_emails_already_waiting(
    admin, biller, client_org, late, hours
):
    worker.billing_jobs()  # prepared while it was off
    hours(1)
    master(admin)
    opt_in(biller, client_org)
    hours(30)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending" and reminder(biller)["auto_send_at"] is None


def test_what_waits_for_a_person(admin, biller, client_org, late, hours):
    master(admin)
    opt_in(biller, client_org)
    worker.billing_jobs()
    hours(24 * 9)  # the worker was down for a week past its time
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending" and reminder(biller)["auto_send_at"] is None
    hours(25)
    assert reminder(biller)["auto_send_at"]
    pay(biller, client_org, 5000, [{"invoice_id": late["id"], "amount_cents": 5000}])
    assert reminder(biller)["stale"]
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"


def test_prepared_by_hand_or_do_not_remind_is_never_sent(admin, biller, client_org, late, hours):
    master(admin)
    opt_in(biller, client_org)
    r = biller.post(f"/api/v1/organizations/{client_org}/reminders", json={})
    assert r.status_code == 201 and r.json()["auto_send_at"] is None
    hours(30)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    biller.post(f"/api/v1/billing-notices/{r.json()['id']}/dismiss", json={"reason": "test"})
    biller.post("/api/v1/billing-notices/prepare-reminders")
    biller.patch(f"/api/v1/organizations/{client_org}/billing", json={"do_not_remind": True})
    hours(60)
    worker.billing_jobs()
    assert not [n for n in notices(biller) if n["status"] == "sent"]


def test_dismissing_or_opting_out_stops_it(admin, biller, client_org, late, hours):
    master(admin)
    opt_in(biller, client_org)
    worker.billing_jobs()
    opt_in(biller, client_org, on=False)
    hours(30)
    worker.billing_jobs()
    n = reminder(biller)
    assert n["status"] == "pending"
    assert (
        biller.post(
            f"/api/v1/billing-notices/{n['id']}/dismiss", json={"reason": "called them"}
        ).json()["status"]
        == "dismissed"
    )
    opt_in(biller, client_org)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "dismissed" and worker_sends().sent == []


def test_one_bad_notice_does_not_stop_the_others(
    admin, biller, client_org, late, hours, monkeypatch, make_org
):
    other = make_org("Beta LLC")["id"]
    contact = {"name": "Bea", "email": "bea@beta.com", "is_billing_contact": True}
    admin.post(f"/api/v1/organizations/{other}/contacts", json=contact)
    overdue(biller, other)
    master(admin)
    opt_in(biller, client_org)
    opt_in(biller, other)
    worker.billing_jobs()
    hours(30)
    real = nsvc._attachments_for

    def broken(ctx, notice):
        if notice.organization_id == client_org:
            raise RuntimeError("pdf")
        return real(ctx, notice)

    monkeypatch.setattr(nsvc, "_attachments_for", broken)
    worker.billing_jobs()
    status = {n["organization_name"]: n["status"] for n in notices(biller)}
    assert status == {"Acme Corp": "pending", "Beta LLC": "sent"}


def test_who_may_switch_it_and_limits(admin, biller, client_org, login, owner):
    url = f"/api/v1/organizations/{client_org}/billing"
    on = {"auto_send_billing_emails": True}
    assert login("manager").patch(url, json=on).status_code == 403
    assert login("tech").patch(url, json=on).status_code == 403
    assert biller.patch("/api/v1/settings", json=on).status_code == 403
    for bad in (0, 169):
        r = admin.patch("/api/v1/settings", json={"auto_send_delay_hours": bad})
        assert r.status_code == 422
    opt_in(biller, client_org)
    first = "SELECT auto_send_billing_since FROM organizations WHERE id = :i"
    since = owner.execute(text(first), {"i": client_org}).scalar_one()
    opt_in(biller, client_org)  # already on: the start does not move
    owner.rollback()
    assert owner.execute(text(first), {"i": client_org}).scalar_one() == since


def test_a_refresh_after_the_sending_time_restarts_the_wait(admin, biller, client_org, late, hours):
    master(admin)
    opt_in(biller, client_org)
    worker.billing_jobs()
    pay(biller, client_org, 5000, [{"invoice_id": late["id"], "amount_cents": 5000}])
    hours(30)
    worker.billing_jobs()
    n = reminder(biller)
    assert n["status"] == "pending" and n["auto_send_at"] is None  # out of date, so held
    r = biller.post(f"/api/v1/billing-notices/{n['id']}/refresh")
    assert r.status_code == 200 and r.json()["auto_send_at"]
    worker.billing_jobs()
    hours(53)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    hours(55)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "sent"


def test_an_edit_restarts_the_wait(admin, biller, client_org, late, hours):
    master(admin)
    opt_in(biller, client_org)
    worker.billing_jobs()
    hours(23)
    url = f"/api/v1/billing-notices/{reminder(biller)['id']}"
    assert biller.patch(url, json={"body_text": "New words"}).status_code == 200
    hours(30)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"
    hours(48)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "sent"


def test_a_refresh_does_not_opt_in_an_email_prepared_before_the_switches(
    admin, biller, client_org, late, hours
):
    worker.billing_jobs()
    hours(1)
    master(admin)
    opt_in(biller, client_org)
    hours(2)
    n = biller.post(f"/api/v1/billing-notices/{reminder(biller)['id']}/refresh").json()
    assert n["auto_send_at"] is None
    hours(30)
    worker.billing_jobs()
    assert reminder(biller)["status"] == "pending"


def test_an_invoice_paid_during_the_wait_holds_its_email(
    admin, biller, client_org, mail_ready, hours
):
    admin.patch(
        "/api/v1/settings",
        json={"auto_prepare_statements": False, "auto_prepare_invoice_emails": True},
    )
    master(admin)
    opt_in(biller, client_org)
    paid, unpaid = (final_invoice(biller, client_org, c) for c in (10000, 20000))
    pay(biller, client_org, 4000, [{"invoice_id": paid["id"], "amount_cents": 4000}])

    def email(inv):
        [n] = [n for n in notices(biller) if inv["id"] in [i["invoice_id"] for i in n["invoices"]]]
        return n

    assert email(paid)["auto_send_at"] is None and email(unpaid)["auto_send_at"]
    hours(30)
    worker.billing_jobs()
    assert (email(paid)["status"], email(unpaid)["status"]) == ("pending", "sent")
    biller.post(f"/api/v1/billing-notices/{email(paid)['id']}/refresh")  # the new balance is right
    worker.billing_jobs()
    n = email(paid)
    assert n["status"] == "pending" and n["auto_send_at"] and n["total_due_cents"] == 6000
    hours(55)
    worker.billing_jobs()
    assert email(paid)["status"] == "sent"
