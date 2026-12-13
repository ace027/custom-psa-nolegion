"""GET /tickets?unscheduled=true: open tickets that are unassigned or have no upcoming visit."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import text


def hours(h):
    return (datetime.now(UTC) + timedelta(hours=h)).isoformat()


def book(admin, ticket, tech_id, start=2, end=3):
    r = admin.post(
        "/api/v1/appointments",
        json={
            "ticket_id": ticket["id"],
            "tech_id": tech_id,
            "starts_at": hours(start),
            "ends_at": hours(end),
            "client_visible": False,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def unscheduled(admin, **params):
    r = admin.get("/api/v1/tickets", params={"unscheduled": "true", **params})
    assert r.status_code == 200, r.text
    return {t["subject"] for t in r.json()["items"]}


def test_unscheduled_filter(admin, make_ticket, make_user, owner):
    tech = make_user("tech", "tess@example.com")["id"]
    make_ticket(subject="Unassigned")
    booked = make_ticket(subject="Booked", assignee_id=tech)
    book(admin, booked, tech)
    cancelled = make_ticket(subject="Cancelled", assignee_id=tech)
    a = book(admin, cancelled, tech)
    r = admin.post(f"/api/v1/appointments/{a['id']}/cancel", json={"reason": "No longer needed"})
    assert r.status_code == 200, r.text
    past = make_ticket(subject="Past", assignee_id=tech)
    p = book(admin, past, tech)
    owner.execute(
        text("UPDATE appointments SET starts_at = :s, ends_at = :e WHERE id = :i"),
        {"s": hours(-3), "e": hours(-2), "i": p["id"]},
    )
    make_ticket(subject="Assigned, never booked", assignee_id=tech)
    closed = make_ticket(subject="Closed")
    admin.patch(f"/api/v1/tickets/{closed['id']}", json={"status": "closed"})

    assert unscheduled(admin) == {"Unassigned", "Cancelled", "Past", "Assigned, never booked"}
    # Without the flag nothing is narrowed.
    assert len(admin.get("/api/v1/tickets").json()["items"]) == 6


def test_unscheduled_combines_with_client_filter(admin, make_ticket, make_org):
    make_ticket(subject="Acme")
    other = make_org("Other Co")
    r = admin.post("/api/v1/tickets", json={"organization_id": other["id"], "subject": "Other"})
    assert r.status_code == 201, r.text
    assert unscheduled(admin) == {"Acme", "Other"}
    assert unscheduled(admin, organization_id=other["id"]) == {"Other"}
    page = admin.get(
        "/api/v1/tickets", params={"unscheduled": "true", "organization_id": other["id"]}
    ).json()
    assert page["total"] == 1
