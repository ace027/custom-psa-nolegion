"""Parity phase 2B: submit / approve / return a week, the edit lock, and the payroll CSV."""

import csv
import io
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text

from tests.test_timekeeping import audit_actions


def business_today() -> date:
    # The API dates time by the Settings time zone (default America/Chicago), not UTC: between
    # midnight UTC and midnight Chicago, UTC is already on the next day (and on Mondays, the next
    # week), which made "this week" look not yet started.
    return datetime.now(ZoneInfo("America/Chicago")).date()


def monday(weeks_back=0):
    today = business_today()
    d = today - timedelta(days=today.weekday())
    return d - timedelta(weeks=weeks_back)


@pytest.fixture
def cat(admin):
    return next(
        c["id"] for c in admin.get("/api/v1/time-categories").json() if c["name"] == "Training"
    )


@pytest.fixture
def wt(admin):
    return admin.get("/api/v1/work-types").json()[0]["id"]


@pytest.fixture
def tech(login):
    return login("tech")


@pytest.fixture
def week(tech, cat, make_ticket, wt):
    """A tech with 90 ticket minutes and 60 internal minutes on this week's Monday."""
    t = make_ticket(subject="VPN")
    day = monday().isoformat()
    e = tech.post(
        f"/api/v1/tickets/{t['id']}/time",
        json={"work_type_id": wt, "minutes": 90, "work_date": day},
    )
    assert e.status_code == 201, e.text
    i = tech.post(
        "/api/v1/internal-time", json={"category_id": cat, "minutes": 60, "work_date": day}
    )
    assert i.status_code == 201, i.text
    return dict(ticket=t, time=e.json(), internal=i.json(), start=day)


def submit(c, start):
    return c.post("/api/v1/timesheet/submit", json={"week_start": start})


def test_open_week_is_open_and_submitting_locks_it(tech, week, cat, wt):
    sheet = tech.get("/api/v1/timesheet", params={"week_start": week["start"]}).json()
    assert sheet["status"] == "open"
    r = submit(tech, week["start"])
    assert r.status_code == 200 and r.json()["status"] == "submitted"
    assert tech.get("/api/v1/timesheet", params={"week_start": week["start"]}).json()["status"] == (
        "submitted"
    )
    # every way of changing that week is now refused
    tid, eid, iid = week["ticket"]["id"], week["time"]["id"], week["internal"]["id"]
    refused = [
        tech.post(
            f"/api/v1/tickets/{tid}/time",
            json={"work_type_id": wt, "minutes": 5, "work_date": week["start"]},
        ),
        tech.patch(f"/api/v1/time-entries/{eid}", json={"minutes": 5}),
        tech.post(f"/api/v1/time-entries/{eid}/void"),
        tech.post(
            "/api/v1/internal-time",
            json={"category_id": cat, "minutes": 5, "work_date": week["start"]},
        ),
        tech.patch(f"/api/v1/internal-time/{iid}", json={"minutes": 5}),
        tech.post(f"/api/v1/internal-time/{iid}/void"),
    ]
    assert [r.status_code for r in refused] == [409] * 6
    assert "locked" in refused[0].json()["detail"]
    # moving an entry INTO a locked week is refused too
    other = tech.post(
        "/api/v1/internal-time",
        json={
            "category_id": cat,
            "minutes": 5,
            "work_date": (monday(1) + timedelta(days=1)).isoformat(),
        },
    ).json()
    assert (
        tech.patch(
            f"/api/v1/internal-time/{other['id']}", json={"work_date": week["start"]}
        ).status_code
        == 409
    )
    # other weeks stay editable
    assert (
        tech.patch(f"/api/v1/internal-time/{other['id']}", json={"minutes": 6}).status_code == 200
    )


def test_admin_cannot_edit_a_locked_week_either(admin, tech, week):
    submit(tech, week["start"])
    assert admin.post(f"/api/v1/time-entries/{week['time']['id']}/void").status_code == 409


def test_submit_rules(tech, admin, week):
    assert submit(tech, (monday() + timedelta(days=1)).isoformat()).status_code == 409  # not Monday
    assert submit(tech, (monday() + timedelta(days=7)).isoformat()).status_code == 409  # future
    assert submit(tech, monday(5).isoformat()).status_code == 409  # nothing logged
    assert submit(tech, week["start"]).status_code == 200
    assert submit(tech, week["start"]).status_code == 409  # already submitted


def test_running_timer_blocks_submitting(tech, week, cat):
    tech.post("/api/v1/timer/start", json={"category_id": cat})
    r = submit(tech, week["start"])
    assert r.status_code == 409 and "timer" in r.json()["detail"]


def test_stopping_a_timer_into_a_locked_week_is_refused_and_kept(tech, week, cat, owner):
    # today is inside this week; lock this week, then try to stop a timer
    submit(tech, week["start"])
    tech.post("/api/v1/timer/start", json={"category_id": cat})
    assert tech.post("/api/v1/timer/stop").status_code == 409
    assert tech.get("/api/v1/timer").json() is not None


def test_approve_and_return_are_admin_only(admin, tech, week, login):
    submit(tech, week["start"])
    body = {"user_id": tech.user["id"], "week_start": week["start"]}
    assert tech.post("/api/v1/timesheet/approve", json=body).status_code == 403
    assert tech.post("/api/v1/timesheet/return", json={**body, "reason": "x"}).status_code == 403
    assert login("billing").post("/api/v1/timesheet/approve", json=body).status_code == 403
    assert tech.get("/api/v1/timesheets").status_code == 403
    r = admin.post("/api/v1/timesheet/approve", json=body)
    assert r.status_code == 200 and r.json()["status"] == "approved" and r.json()["approved_at"]
    assert admin.post("/api/v1/timesheet/approve", json=body).status_code == 409


def test_approve_needs_a_submitted_week(admin, tech, week):
    body = {"user_id": tech.user["id"], "week_start": week["start"]}
    assert admin.post("/api/v1/timesheet/approve", json=body).status_code == 404


def test_return_unlocks_with_a_reason_and_can_be_resubmitted(admin, tech, week, owner):
    submit(tech, week["start"])
    body = {"user_id": tech.user["id"], "week_start": week["start"]}
    assert admin.post("/api/v1/timesheet/return", json={**body, "reason": "  "}).status_code == 422
    r = admin.post("/api/v1/timesheet/return", json={**body, "reason": "Missing Tuesday"})
    assert r.status_code == 200 and r.json()["status"] == "returned"
    sheet = tech.get("/api/v1/timesheet", params={"week_start": week["start"]}).json()
    assert sheet["status"] == "returned" and sheet["return_reason"] == "Missing Tuesday"
    assert (
        tech.patch(f"/api/v1/time-entries/{week['time']['id']}", json={"minutes": 100}).status_code
        == 200
    )
    assert submit(tech, week["start"]).json()["status"] == "submitted"
    # an approved week can also be returned
    admin.post("/api/v1/timesheet/approve", json=body)
    assert (
        admin.post("/api/v1/timesheet/return", json={**body, "reason": "Typo"}).status_code == 200
    )
    assert {"timesheet.submit", "timesheet.approve", "timesheet.return"} <= set(
        audit_actions(owner)
    )


def test_admin_can_approve_their_own_week(admin, cat):
    admin.post(
        "/api/v1/internal-time",
        json={"category_id": cat, "minutes": 30, "work_date": monday().isoformat()},
    )
    assert submit(admin, monday().isoformat()).status_code == 200
    r = admin.post(
        "/api/v1/timesheet/approve",
        json={"user_id": admin.user["id"], "week_start": monday().isoformat()},
    )
    assert r.status_code == 200


def test_queue_lists_and_filters(admin, tech, week):
    assert admin.get("/api/v1/timesheets").json() == []
    submit(tech, week["start"])
    rows = admin.get("/api/v1/timesheets").json()
    assert len(rows) == 1 and rows[0]["total_minutes"] == 150 and rows[0]["status"] == "submitted"
    assert admin.get("/api/v1/timesheets", params={"status": "approved"}).json() == []
    assert admin.get("/api/v1/timesheets", params={"status": "nope"}).status_code == 422


def test_payroll_csv_has_only_approved_weeks(admin, tech, week, cat):
    p = {"from": monday(1).isoformat(), "to": (monday() + timedelta(days=6)).isoformat()}
    assert (
        admin.get("/api/v1/timesheets/export.csv", params=p).text.count("\r\n") == 1
    )  # header only
    submit(tech, week["start"])
    assert (
        admin.get("/api/v1/timesheets/export.csv", params=p).text.count("\r\n") == 1
    )  # not approved
    admin.post(
        "/api/v1/timesheet/approve", json={"user_id": tech.user["id"], "week_start": week["start"]}
    )
    r = admin.get("/api/v1/timesheets/export.csv", params=p)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    rows = list(csv.reader(io.StringIO(r.text)))
    assert rows[0] == ["Employee", "Email", "Date", "Category", "Hours"]
    assert sorted((x[3], x[4]) for x in rows[1:]) == [("Ticket time", "1.50"), ("Training", "1.00")]
    assert all(x[1] == tech.user["email"] and x[2] == week["start"] for x in rows[1:])
    # a returned week drops out again
    admin.post(
        "/api/v1/timesheet/return",
        json={"user_id": tech.user["id"], "week_start": week["start"], "reason": "x"},
    )
    assert admin.get("/api/v1/timesheets/export.csv", params=p).text.count("\r\n") == 1


def test_payroll_csv_range_and_voided_time(admin, tech, week, cat, owner):
    submit(tech, week["start"])
    admin.post(
        "/api/v1/timesheet/approve", json={"user_id": tech.user["id"], "week_start": week["start"]}
    )
    owner.execute(text("UPDATE internal_time_entries SET voided_at = now()"))
    p = {"from": week["start"], "to": week["start"]}
    rows = list(csv.reader(io.StringIO(admin.get("/api/v1/timesheets/export.csv", params=p).text)))
    assert [x[3] for x in rows[1:]] == ["Ticket time"]  # voided internal time excluded
    bad = admin.get(
        "/api/v1/timesheets/export.csv", params={"from": "2026-02-02", "to": "2026-01-01"}
    )
    assert bad.status_code == 409
    assert "report.export" in audit_actions(owner)


# ---- an admin corrects someone's week ----
def test_admin_reopens_corrects_and_resubmits_an_approved_week(
    admin, tech, week, cat, wt, owner, make_ticket
):
    uid, start = tech.user["id"], week["start"]
    submit(tech, start)
    target = {"user_id": uid, "week_start": start}
    assert admin.post("/api/v1/timesheet/approve", json=target).status_code == 200
    eid, iid = week["time"]["id"], week["internal"]["id"]
    # the lock holds for admins too until the week is returned with a reason
    assert admin.patch(f"/api/v1/time-entries/{eid}", json={"minutes": 30}).status_code == 409
    r = admin.post("/api/v1/timesheet/return", json={**target, "reason": "Wrong hours"})
    assert r.status_code == 200
    assert admin.patch(f"/api/v1/time-entries/{eid}", json={"minutes": 30}).status_code == 200
    assert admin.patch(f"/api/v1/internal-time/{iid}", json={"minutes": 45}).status_code == 200
    added = admin.post(
        "/api/v1/internal-time",
        json={"category_id": cat, "minutes": 15, "work_date": start, "user_id": uid},
    )
    assert added.status_code == 201
    r = admin.post("/api/v1/timesheet/submit", json=target)
    assert r.status_code == 200 and (r.json()["user_id"], r.json()["status"]) == (uid, "submitted")
    assert admin.post("/api/v1/timesheet/approve", json=target).status_code == 200
    sheet = admin.get("/api/v1/timesheet", params=target).json()
    assert (sheet["status"], sheet["total_minutes"]) == ("approved", 90)
    assert {(e["kind"], e["type_id"]) for e in sheet["entries"]} == {
        ("ticket", wt),
        ("internal", cat),
    }
    # the audit log names the admin, not the week's owner
    actors = owner.execute(
        text("SELECT actor_id FROM audit_log WHERE action = 'timesheet.submit' ORDER BY id")
    ).scalars()
    assert list(actors) == [uid, admin.user["id"]]


def test_only_admins_submit_for_someone_else(admin, tech, week, login, cat):
    body = {"week_start": week["start"], "user_id": tech.user["id"]}
    assert login("manager").post("/api/v1/timesheet/submit", json=body).status_code == 403
    assert tech.post("/api/v1/timesheet/submit", json=body).status_code == 200  # own id is fine
    r = admin.post("/api/v1/timesheet/submit", json={**body, "user_id": 99999})
    assert r.status_code == 404


def test_submitting_for_someone_checks_their_timer_not_the_admins(admin, tech, week, cat):
    body = {"week_start": week["start"], "user_id": tech.user["id"]}
    assert admin.post("/api/v1/timer/start", json={"category_id": cat}).status_code == 201
    assert tech.post("/api/v1/timer/start", json={"category_id": cat}).status_code == 201
    r = admin.post("/api/v1/timesheet/submit", json=body)
    assert r.status_code == 409 and "They have a timer" in r.json()["detail"]
    assert tech.delete("/api/v1/timer").status_code == 204
    assert admin.post("/api/v1/timesheet/submit", json=body).status_code == 200


def test_time_partly_covered_by_a_block_is_locked_and_shown_as_invoiced(admin, tech, week, owner):
    eid = week["time"]["id"]
    owner.execute(
        text("UPDATE time_entries SET block_minutes_covered = 30 WHERE id = :i"), {"i": eid}
    )
    assert admin.patch(f"/api/v1/time-entries/{eid}", json={"minutes": 5}).status_code == 409
    r = admin.post(f"/api/v1/time-entries/{eid}/void")
    assert r.status_code == 409 and "block" in r.json()["detail"]
    sheet = tech.get("/api/v1/timesheet", params={"week_start": week["start"]}).json()
    assert next(e for e in sheet["entries"] if e["kind"] == "ticket")["invoiced"] is True


def test_automation_time_is_not_payroll_hours(admin, tech, week, wt):
    r = tech.post(
        f"/api/v1/tickets/{week['ticket']['id']}/time",
        json={
            "work_type_id": wt,
            "minutes": 240,
            "work_date": week["start"],
            "entry_type": "automation",
        },
    )
    assert r.status_code == 201, r.text
    submit(tech, week["start"])
    target = {"user_id": tech.user["id"], "week_start": week["start"]}
    assert admin.get("/api/v1/timesheets").json()[0]["total_minutes"] == 150
    admin.post("/api/v1/timesheet/approve", json=target)
    p = {"from": week["start"], "to": week["start"]}
    rows = list(csv.reader(io.StringIO(admin.get("/api/v1/timesheets/export.csv", params=p).text)))
    assert sorted((x[3], x[4]) for x in rows[1:]) == [("Ticket time", "1.50"), ("Training", "1.00")]


def test_the_owner_sees_what_an_admin_changed(admin, tech, week, cat):
    eid, iid = week["time"]["id"], week["internal"]["id"]

    def changes():
        p = {"week_start": week["start"]}
        return tech.get("/api/v1/timesheet", params=p).json()["changes"]

    tech.patch(f"/api/v1/internal-time/{iid}", json={"minutes": 50})
    admin.patch(f"/api/v1/time-entries/{eid}", json={"agreement_id": None})
    assert changes() == []  # their own edits and billing-only changes are not listed
    admin.patch(f"/api/v1/time-entries/{eid}", json={"minutes": 30})
    admin.post(f"/api/v1/internal-time/{iid}/void")
    admin.post(
        "/api/v1/internal-time",
        json={
            "category_id": cat,
            "minutes": 15,
            "work_date": week["start"],
            "user_id": tech.user["id"],
        },
    )
    got = changes()
    assert [(c["action"], c["minutes_before"], c["minutes_after"]) for c in got] == [
        ("changed", 90, 30),
        ("voided", 50, 50),
        ("added", None, 15),
    ]
    assert got[0]["label"].endswith("VPN") and got[1]["label"] == "Training"
    assert {c["by"] for c in got} == {admin.get("/api/v1/auth/me").json()["display_name"]}


def test_admin_finishes_the_last_week_of_someone_who_left(admin, tech, week, cat, wt, owner):
    uid, tid = tech.user["id"], week["ticket"]["id"]
    owner.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": uid})
    internal = {"category_id": cat, "minutes": 15, "user_id": uid}
    ticket = {"work_type_id": wt, "minutes": 15, "user_id": uid}
    for url, body in (("/api/v1/internal-time", internal), (f"/api/v1/tickets/{tid}/time", ticket)):
        r = admin.post(url, json=body)
        assert r.status_code == 409 and "choose the date" in r.json()["detail"]
        assert admin.post(url, json={**body, "work_date": week["start"]}).status_code == 201
        r = admin.post(url, json={**body, "user_id": 99999, "work_date": week["start"]})
        assert r.status_code == 409
    body = {"user_id": uid, "week_start": week["start"]}
    assert admin.post("/api/v1/timesheet/submit", json=body).status_code == 200
