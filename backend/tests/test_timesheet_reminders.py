"""Weekly timesheet reminders to staff: off by default, once per person and week."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text

from app import timesheet_reminders, worker
from app.db import new_session, set_org_scope
from app.deps import Ctx
from app.scope import Scope
from tests.test_timesheet_approval import monday

TZ = ZoneInfo("America/Chicago")  # the default Settings time zone
LAST = monday(1)


def at(days=0, hour=9, minute=0):
    """A time this week, `days` after Monday, in the business time zone."""
    d = monday() + timedelta(days=days)
    return datetime(d.year, d.month, d.day, hour, minute, tzinfo=TZ).astimezone(UTC)


@pytest.fixture
def scan():
    def _scan(when=None):
        with new_session() as db:
            set_org_scope(db, "all")
            n = timesheet_reminders.scan(
                Ctx(db=db, user=None, scope=Scope.all()), when or at(hour=12)
            )
            db.commit()
            return n

    return _scan


@pytest.fixture
def tech(admin, login, owner):
    """Only the tech is due a reminder: they joined long ago and the admin opted out."""
    c = login("tech")
    owner.execute(text("UPDATE users SET created_at = now() - interval '60 days'"))
    r = admin.patch("/api/v1/auth/me/notifications", json={"notify_timesheet": False})
    assert r.status_code == 200 and r.json()["notify_timesheet"] is False
    return c


@pytest.fixture
def on(admin, owner):
    r = admin.patch("/api/v1/settings", json={"timesheet_reminders_enabled": True})
    assert r.status_code == 200
    owner.execute(text("UPDATE mailbox_status SET mailbox = 'support@msp.example'"))


@pytest.fixture
def logged(admin, tech):
    cat = admin.get("/api/v1/time-categories").json()[0]["id"]
    r = tech.post(
        "/api/v1/internal-time",
        json={"category_id": cat, "minutes": 95, "work_date": LAST.isoformat()},
    )
    assert r.status_code == 201


def emails(owner):
    return owner.execute(
        text("SELECT * FROM email_messages WHERE subject LIKE 'PSA: submit your%' ORDER BY id")
    ).fetchall()


def test_off_by_default(admin, tech, scan, owner):
    owner.execute(text("UPDATE mailbox_status SET mailbox = 'support@msp.example'"))
    assert admin.get("/api/v1/settings").json()["timesheet_reminders_enabled"] is False
    assert scan() == 0 and emails(owner) == []


def test_silent_and_unrecorded_without_a_mailbox(tech, on, scan, owner):
    owner.execute(text("UPDATE mailbox_status SET mailbox = NULL"))
    assert scan() == 0
    assert owner.execute(text("SELECT count(*) FROM timesheet_reminders")).scalar_one() == 0


def test_one_email_per_person_and_week(tech, on, logged, scan, owner):
    assert scan() == 1
    assert scan() == 0 and scan(at(days=4)) == 0
    (mail,) = emails(owner)
    assert mail.to_emails == [tech.user["email"]] and mail.send_status == "pending"
    assert mail.auto_generated and mail.organization_id is None
    assert f"/timesheet?week={LAST.isoformat()}" in mail.body_text
    assert "Logged so far: 1h 35m" in mail.body_text
    assert scan(at(days=7)) == 1  # the next week is a new reminder


def test_waits_for_business_hours_on_monday(admin, tech, on, scan):
    start = admin.get("/api/v1/settings").json()["business_start_minute"]
    opening = at(hour=0) + timedelta(minutes=start)
    assert scan(opening - timedelta(minutes=1)) == 0
    assert scan(opening) == 1


def test_submitted_weeks_are_left_alone_and_returned_ones_are_not(
    admin, tech, on, logged, scan, owner
):
    week = {"week_start": LAST.isoformat()}
    assert tech.post("/api/v1/timesheet/submit", json=week).status_code == 200
    assert scan() == 0
    body = {**week, "user_id": tech.user["id"], "reason": "Tuesday is missing"}
    assert admin.post("/api/v1/timesheet/return", json=body).status_code == 200
    assert scan() == 1
    assert "was returned to you" in emails(owner)[0].body_text


def test_skips_people_who_do_not_log_time_left_opted_out_or_joined_later(
    tech, login, on, scan, owner
):
    login("billing"), login("read_only")
    owner.execute(text("UPDATE users SET created_at = now() - interval '60 days'"))
    uid = {"u": tech.user["id"]}
    for off, back in (
        ("is_active = false", "is_active = true"),
        ("notify_timesheet = false", "notify_timesheet = true"),
        ("created_at = now() + interval '7 days'", "created_at = now() - interval '60 days'"),
    ):
        owner.execute(text(f"UPDATE users SET {off} WHERE id = :u"), uid)
        assert scan() == 0, off
        owner.execute(text(f"UPDATE users SET {back} WHERE id = :u"), uid)
    assert scan() == 1


def test_the_worker_job_checks_at_most_every_interval(tech, on, monkeypatch):
    calls = []
    monkeypatch.setattr(worker, "_last_timesheet", None)
    monkeypatch.setattr(timesheet_reminders, "scan", lambda ctx, now: calls.append(now) or 0)
    worker.timesheet_jobs()
    worker.timesheet_jobs()
    assert len(calls) == 1
