"""PSA-side reads for the RMM pages (Phase 29): linked clients and sites, device -> PSA records."""

import uuid

import pytest
from sqlalchemy import text

BASE = "/api/v1/rmm"


def _link(owner, table, row_id, column):
    rmm_id = str(uuid.uuid4())
    owner.execute(
        text(f"UPDATE {table} SET {column} = :r WHERE id = :i"), {"r": rmm_id, "i": row_id}
    )
    return rmm_id


def test_context_lists_linked_orgs_with_their_sites(admin, login, owner, make_org):
    beta, acme = make_org("Beta Ltd"), make_org("Acme Corp")
    make_org("Unlinked Co")
    gone = make_org("Gone Inc")
    beta_id = _link(owner, "organizations", beta["id"], "rmm_client_id")
    acme_id = _link(owner, "organizations", acme["id"], "rmm_client_id")
    _link(owner, "organizations", gone["id"], "rmm_client_id")
    admin.post(f"/api/v1/organizations/{gone['id']}/archive")
    hq = admin.post(f"/api/v1/organizations/{acme['id']}/sites", json={"name": "HQ"}).json()
    lab = admin.post(f"/api/v1/organizations/{acme['id']}/sites", json={"name": "Annex"}).json()
    old = admin.post(f"/api/v1/organizations/{acme['id']}/sites", json={"name": "Old"}).json()
    owner.execute(text("UPDATE sites SET archived_at = now() WHERE id = :i"), {"i": old["id"]})
    hq_id = _link(owner, "sites", hq["id"], "rmm_site_id")

    r = login("tech").get(f"{BASE}/context")
    assert r.status_code == 200, r.text
    assert r.json() == {
        "clients": [
            {
                "organization_id": acme["id"],
                "name": "Acme Corp",
                "rmm_client_id": acme_id,
                "sites": [
                    {"site_id": lab["id"], "name": "Annex", "rmm_site_id": None},
                    {"site_id": hq["id"], "name": "HQ", "rmm_site_id": hq_id},
                ],
            },
            {
                "organization_id": beta["id"],
                "name": "Beta Ltd",
                "rmm_client_id": beta_id,
                "sites": [],
            },
        ]
    }


@pytest.mark.parametrize("path", ["context", f"devices/{uuid.uuid4()}/psa"])
def test_billing_role_is_refused(login, path):
    assert login("billing").get(f"{BASE}/{path}").status_code == 403


def test_psa_returns_asset_org_and_open_tickets(login, admin, owner, make_ticket, org_ctx):
    device = str(uuid.uuid4())
    asset_id = owner.execute(
        text(
            "INSERT INTO assets (organization_id, kind, source, name) "
            "VALUES (:o, 'computer', 'manual', 'PC-1') RETURNING id"
        ),
        {"o": org_ctx["org"]},
    ).scalar()
    integration_id = owner.execute(
        text(
            "INSERT INTO integrations (kind, name, base_url) "
            "VALUES ('rmm', 'RMM', 'http://rmm.test') RETURNING id"
        )
    ).scalar()
    owner.execute(
        text(
            "INSERT INTO asset_sources (asset_id, organization_id, integration_id, external_id, "
            "data, data_hash) VALUES (:a, :o, :i, :d, '{}'::jsonb, 'h')"
        ),
        {"a": asset_id, "o": org_ctx["org"], "i": integration_id, "d": device},
    )
    first, second, closed = make_ticket(subject="One"), make_ticket(subject="Two"), make_ticket()
    make_ticket(subject="Other device")
    for t in (first, second, closed):
        owner.execute(
            text("UPDATE tickets SET asset_id = :a WHERE id = :t"), {"a": asset_id, "t": t["id"]}
        )
    admin.patch(f"/api/v1/tickets/{closed['id']}", json={"status": "closed"})

    r = login("tech").get(f"{BASE}/devices/{device.upper()}/psa")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["organization"] == {"id": org_ctx["org"], "name": "Acme Corp"}
    assert body["asset"] == {"id": asset_id, "name": "PC-1"}
    assert [t["id"] for t in body["open_tickets"]] == [second["id"], first["id"]]
    assert body["open_tickets"][0] == {"id": second["id"], "subject": "Two", "status": "new"}


def test_psa_for_an_unknown_device_is_all_empty(login):
    r = login("tech").get(f"{BASE}/devices/{uuid.uuid4()}/psa")
    assert r.status_code == 200
    assert r.json() == {"organization": None, "asset": None, "open_tickets": []}


def test_psa_for_a_non_uuid_device_is_404(login):
    assert login("tech").get(f"{BASE}/devices/not-a-uuid/psa").status_code == 404
