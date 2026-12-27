"""Business hours per client: which hours a ticket's SLA clock runs on, and what a change may move."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.sla import Calendar, add_business_minutes
from tests.test_portal import (  # noqa: F401  (fixtures)
    add_contact,
    link_emails,
    portal_on,
    sign_in,
    two_clients,
)
from tests.test_report_metrics import add_ticket

ALWAYS = {
    "timezone": "UTC",
    "business_days": [0, 1, 2, 3, 4, 5, 6],
    "business_start_minute": 0,
    "business_end_minute": 1440,
    "observe_holidays": False,
}
NIGHTS = {
    "timezone": "Asia/Tokyo",
    "business_days": [5, 6],
    "business_start_minute": 600,
    "business_end_minute": 660,
    "observe_holidays": True,
}
COMPANY = Calendar(ZoneInfo("America/Chicago"), frozenset(range(5)), 480, 1020)


def cal(h):
    return Calendar.from_settings(type("H", (), h))


def dt(s):
    return datetime.fromisoformat(s)


def put(client, org, body=ALWAYS, status=200):
    r = client.put(f"/api/v1/organizations/{org}/business-hours", json=body)
    assert r.status_code == status, r.text
    return r.json()


def new_ticket(client, org=None, **kw):
    r = client.post("/api/v1/tickets", json={"organization_id": org, "subject": "x", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def unmatched(client, owner, org):
    """A ticket with no client yet, as the mail worker creates for an unknown sender."""
    t = new_ticket(client, org)
    owner.execute(
        text("UPDATE tickets SET organization_id = NULL, source = 'email' WHERE id = :i"),
        {"i": t["id"]},
    )
    return t


def get(client, t):
    return client.get(f"/api/v1/tickets/{t['id']}").json()


def patch(client, t, **body):
    r = client.patch(f"/api/v1/tickets/{t['id']}", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def runs_on(ticket, calendar, first=240, resolution=1440):
    """The ticket's due dates are Normal-priority targets counted on this calendar."""
    created = dt(ticket["created_at"])
    return dt(ticket["sla_first_response_due"]) == add_business_minutes(
        created, first, calendar
    ) and dt(ticket["sla_resolution_due"]) == add_business_minutes(created, resolution, calendar)


@pytest.fixture(autouse=True)
def company_hours(owner):
    owner.execute(
        text(
            "UPDATE settings SET timezone = 'America/Chicago', business_days = '{0,1,2,3,4}', "
            "business_start_minute = 480, business_end_minute = 1020"
        )
    )


# ---- which hours a ticket gets ----
def test_each_client_runs_on_its_own_hours_and_the_rest_on_ours(admin, make_org):
    own, other = make_org("Own")["id"], make_org("Other")["id"]
    put(admin, own)
    assert runs_on(new_ticket(admin, own), cal(ALWAYS))
    assert runs_on(new_ticket(admin, other), COMPANY)


def test_holidays_stop_the_clock_only_when_the_client_observes_them(admin, make_org):
    today = datetime.now(UTC).date().isoformat()
    admin.post("/api/v1/holidays", json={"on_date": today, "name": "Closed"})
    a, b = make_org("Observes")["id"], make_org("Does not")["id"]
    put(admin, a, {**ALWAYS, "observe_holidays": True})
    put(admin, b)
    closed = Calendar(
        ZoneInfo("UTC"), frozenset(range(7)), 0, 1440, {datetime.now(UTC).date(): None}
    )
    assert runs_on(new_ticket(admin, a), closed)
    assert runs_on(new_ticket(admin, b), cal(ALWAYS))


def test_a_portal_ticket_gets_the_clients_hours(admin, owner, two_clients, sign_in):  # noqa: F811
    a, _ = two_clients
    put(admin, a)
    add_contact(admin, a, "Pat", "pat@acme.com")
    r = sign_in("pat@acme.com").post(
        "/api/v1/portal/tickets", json={"subject": "Help", "description": "Broken"}
    )
    assert r.status_code == 201, r.text
    row = owner.execute(text("SELECT id FROM tickets")).one()
    assert runs_on(get(admin, {"id": row.id}), cal(ALWAYS))


# ---- changing hours ----
def test_changing_or_clearing_hours_moves_new_tickets_only(admin, make_org):
    org = make_org()["id"]
    before = new_ticket(admin, org)
    put(admin, org)
    during = new_ticket(admin, org)
    put(admin, org, NIGHTS)
    after = new_ticket(admin, org)
    assert admin.delete(f"/api/v1/organizations/{org}/business-hours").status_code == 204
    cleared = new_ticket(admin, org)
    for t, calendar in ((before, COMPANY), (during, cal(ALWAYS)), (after, cal(NIGHTS))):
        assert runs_on(get(admin, t), calendar)
        # a priority change recomputes, still on the hours the clock started with
        assert runs_on(patch(admin, t, priority_id=1), calendar, 30, 240)
    assert runs_on(cleared, COMPANY)


def test_a_pause_is_credited_in_the_tickets_own_hours(admin, owner, make_org):
    org = make_org()["id"]
    put(admin, org)
    t = new_ticket(admin, org)
    patch(admin, t, status="waiting_on_customer")
    put(admin, org, NIGHTS)
    owner.execute(text("UPDATE tickets SET sla_paused_at = now() - interval '600 minutes'"))
    assert runs_on(patch(admin, t, status="open"), cal(ALWAYS), 840, 2040)


def test_a_final_result_in_the_report_does_not_change_with_the_hours(admin, owner, make_org):
    org = make_org()["id"]
    put(admin, org)
    hours_id = owner.execute(text("SELECT id FROM client_business_hours")).scalar_one()
    created = datetime(2026, 3, 7, tzinfo=UTC)  # a Saturday: no company hours at all
    done = datetime(2026, 3, 7, 5, tzinfo=UTC)
    add_ticket(
        owner,
        org,
        "Normal",
        created,
        business_hours_id=hours_id,
        first_responded_at=done,
        resolved_at=done,
        sla_first_response_due=datetime(2026, 3, 7, 4, tzinfo=UTC),
        sla_resolution_due=datetime(2026, 3, 8, tzinfo=UTC),
    )

    def report():
        r = admin.get("/api/v1/reports/sla", params={"from": "2026-03-01", "to": "2026-03-31"})
        assert r.status_code == 200, r.text
        return r.json()["totals"]

    first = report()
    assert first["resolution"]["p50_minutes"] == 300
    put(admin, org, NIGHTS)
    assert report() == first
    admin.delete(f"/api/v1/organizations/{org}/business-hours")
    assert report() == first


# ---- matching an unmatched ticket to a client ----
def test_triage_starts_the_clients_clock_but_keeps_an_answered_first_response(
    admin, owner, make_org
):
    org = make_org()["id"]
    fresh, answered, closed = (unmatched(admin, owner, org) for _ in range(3))
    put(admin, org)
    owner.execute(
        text("UPDATE tickets SET first_responded_at = now() WHERE id = :i"), {"i": answered["id"]}
    )
    patch(admin, closed, status="resolved")
    assert runs_on(patch(admin, fresh, organization_id=org), cal(ALWAYS))
    after = patch(admin, answered, organization_id=org)
    assert after["sla_first_response_due"] == answered["sla_first_response_due"]
    assert dt(after["sla_resolution_due"]) == add_business_minutes(
        dt(after["created_at"]), 1440, cal(ALWAYS)
    )
    assert runs_on(patch(admin, closed, organization_id=org), COMPANY)


# ---- the setting itself ----
def test_hours_are_versioned_audited_and_idempotent(admin, owner, make_org):
    org = make_org()["id"]
    url = f"/api/v1/organizations/{org}/business-hours"
    assert admin.get(url).json() is None
    assert admin.delete(url).status_code == 204  # nothing to clear
    put(admin, org, {**ALWAYS, "business_days": [6, 0, 1, 2, 3, 4, 5, 6][:7]})
    first = put(admin, org)
    assert first["business_days"] == ALWAYS["business_days"]
    put(admin, org, NIGHTS)
    got = admin.get(url).json()
    assert {k: got[k] for k in NIGHTS} == NIGHTS
    admin.delete(url)
    assert admin.get(url).json() is None
    rows = owner.execute(
        text("SELECT ended_at IS NOT NULL AS ended FROM client_business_hours")
    ).all()
    assert [r.ended for r in rows] == [True, True]
    actions = owner.execute(
        text("SELECT action FROM audit_log WHERE action LIKE 'business_hours%' ORDER BY id")
    ).scalars()
    assert list(actions) == ["business_hours.set", "business_hours.set", "business_hours.cleared"]


@pytest.mark.parametrize(
    "bad,status",
    [
        ({"timezone": "Mars/Olympus"}, 409),
        ({"timezone": "../etc"}, 409),
        ({"business_days": [7]}, 409),
        ({"business_days": []}, 422),
        ({"business_start_minute": 600, "business_end_minute": 600}, 409),
        ({"business_end_minute": 1441}, 422),
    ],
)
def test_bad_hours_are_refused(admin, make_org, bad, status):
    org = make_org()["id"]
    put(admin, org, {**ALWAYS, **bad}, status)
    assert admin.get(f"/api/v1/organizations/{org}/business-hours").json() is None


def test_unknown_client_is_404(admin):
    put(admin, 999, status=404)
    assert admin.get("/api/v1/organizations/999/business-hours").status_code == 404
    assert admin.delete("/api/v1/organizations/999/business-hours").status_code == 404


def test_a_ticket_cannot_point_at_another_clients_hours(admin, owner, make_org):
    a, b = make_org("A")["id"], make_org("B")["id"]
    put(admin, a)
    t = new_ticket(admin, b)
    with pytest.raises(DBAPIError):
        owner.execute(
            text(
                "UPDATE tickets SET business_hours_id = (SELECT id FROM client_business_hours) "
                "WHERE id = :i"
            ),
            {"i": t["id"]},
        )
