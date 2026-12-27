"""Tickets made from security findings: one open ticket each, and closed only on evidence."""

import pytest
from sqlalchemy import text

from app import worker
from tests.test_asset_sync import dev
from tests.test_portal import add_contact, link_emails, portal_on, sign_in, token_for  # noqa: F401
from tests.test_project_billing import run, task_ticket, tm
from tests.test_security_posture import ago, findings, synced  # noqa: F401
from tests.vendorfakes import run_sync, vendors  # noqa: F401

URL = "/api/v1/security/tickets"


@pytest.fixture
def quiet(admin, synced):  # noqa: F811
    return findings(admin, check="silent")[0]


def make(c, row, check="silent", status=201):
    r = c.post(URL, json={"asset_id": row["asset_id"], "check": check})
    assert r.status_code == status, r.text
    return r.json()


def ticket(c, made):
    return c.get(f"/api/v1/tickets/{made['ticket_id']}").json()


def follow_up(monkeypatch):
    monkeypatch.setattr(worker, "_last_security", None)
    worker.security_jobs()


def back_online(synced):  # noqa: F811
    _, i, v = synced
    v.assets["7"] = [dev("2", "PC-QUIET", "SER-QUIET-02", last_seen=ago(0))]
    run_sync(i["id"])


def test_a_problem_has_one_open_ticket(admin, quiet, synced):  # noqa: F811
    made = make(admin, quiet)
    t = ticket(admin, made)
    assert t["source"] == "security" and t["organization_id"] == synced[0]["id"]
    assert t["subject"] == "[Security] PC-QUIET: No contact for over 14 days"
    assert t["asset_id"] == quiet["asset_id"] and "Device: PC-QUIET" in t["description"]
    assert findings(admin, check="silent")[0]["ticket_id"] == made["ticket_id"]
    make(admin, quiet, status=409)
    # another problem on the same device is another finding
    assert findings(admin, check="warranty")[0]["ticket_id"] is None
    make(admin, quiet, check="warranty")


def test_a_resolved_ticket_makes_room_for_a_linked_new_one(admin, quiet, owner):
    first = make(admin, quiet)
    admin.patch(f"/api/v1/tickets/{first['ticket_id']}", json={"status": "resolved"})
    assert findings(admin, check="silent")[0]["ticket_id"] is None
    second = make(admin, quiet)
    link = owner.execute(text("SELECT source_ticket_id, target_ticket_id FROM ticket_links")).one()
    assert set(link) == {first["ticket_id"], second["ticket_id"]}


def test_only_real_unaccepted_problems_get_a_ticket(admin, quiet, login, owner):
    make(admin, quiet, check="unmanaged", status=409)
    make(admin, quiet, check="alerts", status=409)
    make(admin, {"asset_id": 999}, status=404)
    make(login("read_only"), quiet, status=403)
    owner.execute(
        text(
            "INSERT INTO risk_acceptances (organization_id, asset_id, check_key, reason, "
            "expires_on, created_by) SELECT :o, :a, 'silent', 'spare', current_date + 9, min(id) "
            "FROM users"
        ),
        {"o": quiet["organization_id"], "a": quiet["asset_id"]},
    )
    make(admin, quiet, status=409)


def test_it_is_resolved_once_the_problem_is_gone(admin, quiet, synced, monkeypatch):  # noqa: F811
    made = make(admin, quiet)
    follow_up(monkeypatch)
    assert ticket(admin, made)["status"] != "resolved"  # still a problem
    back_online(synced)
    follow_up(monkeypatch)
    assert ticket(admin, made)["status"] == "resolved"


def test_a_ticket_someone_works_on_stays_open(admin, quiet, synced, owner, monkeypatch):  # noqa: F811
    made = make(admin, quiet)
    admin.post(
        f"/api/v1/tickets/{made['ticket_id']}/notes",
        json={"body": "Called them", "visibility": "internal"},
    )
    back_online(synced)
    follow_up(monkeypatch)
    follow_up(monkeypatch)
    assert ticket(admin, made)["status"] != "resolved"
    said = "SELECT count(*) FROM ticket_notes WHERE body LIKE '%no longer shows%'"
    assert owner.execute(text(said)).scalar_one() == 1


def test_not_measured_is_not_gone(admin, quiet, synced, owner, monkeypatch):  # noqa: F811
    made = make(admin, quiet)
    back_online(synced)
    owner.execute(text("UPDATE integrations SET last_sync_at = now() - interval '9 days'"))
    follow_up(monkeypatch)
    assert ticket(admin, made)["status"] != "resolved"
    admin.patch(f"/api/v1/integrations/{synced[1]['id']}", json={"enabled": False})
    follow_up(monkeypatch)
    assert ticket(admin, made)["status"] != "resolved"


def test_the_portal_shows_them_only_to_the_ticket_s_own_contact(
    admin,
    quiet,
    synced,  # noqa: F811
    sign_in,  # noqa: F811
):
    made, org = make(admin, quiet), synced[0]["id"]
    contact = add_contact(admin, org, "Pat", "pat@acme.com")
    flags = f"/api/v1/contacts/{contact['id']}"
    assert admin.patch(flags, json={"portal_org_tickets": True}).status_code == 200
    c = sign_in("pat@acme.com")
    one = f"/api/v1/portal/tickets/{made['ticket_id']}"
    assert c.get("/api/v1/portal/tickets").json() == [] and c.get(one).status_code == 404
    r = admin.patch(f"/api/v1/tickets/{made['ticket_id']}", json={"contact_id": contact["id"]})
    assert r.status_code == 200, r.text
    assert c.get(one).status_code == 200


@pytest.mark.parametrize("project", [False, True])
@pytest.mark.parametrize(
    ("source", "title"), [("security", "Security work"), ("rmm", "Monitoring alert")]
)
def test_time_on_a_ticket_made_by_software_has_a_plain_invoice_line(
    admin, biller, org_ctx, make_ticket, log, wt, owner, project, source, title
):
    org, day = org_ctx["org"], "2026-07-10"
    if project:
        pid = tm(admin, org, 100_000)["id"]
        tickets = [task_ticket(admin, pid), task_ticket(admin, pid)]  # the second is capped
    else:
        tickets = [make_ticket()["id"]]
    owner.execute(
        text("UPDATE tickets SET source = :s, subject = '[X] PC-QUIET: Firewall off'"),
        {"s": source},
    )
    for t in tickets:
        log(t, wt["Remote"], 300, work_date=day)
    if project:
        inv = run(biller, "2026-07")
    else:
        inv = biller.post("/api/v1/invoices", json={"organization_id": org}).json()
    said = [ln["description"] for ln in inv["lines"]]
    assert len(said) == len(tickets) and all(f": {title} (Remote, hours)" in s for s in said)
    assert all(s.startswith("Ticket #") for s in said)
    assert "PC-QUIET" not in str(said) and "Firewall" not in str(said)
