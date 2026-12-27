"""Security posture: what counts as a problem, and what is reported as not measured."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app import os_support
from tests.conftest import biz_today
from tests.test_asset_sync import iso, setup_rmm
from tests.test_integrations import connect
from tests.test_rmm_alerts import configure, poll
from tests.vendorfakes import HUDU, alert, dev, run_sync, vendors  # noqa: F401


def ago(days):
    return datetime.now(UTC) - timedelta(days=days)


def overview(c, **q):
    r = c.get("/api/v1/security/overview", params=q)
    assert r.status_code == 200, r.text
    return r.json()


def findings(c, **q):
    r = c.get("/api/v1/security/findings", params=q)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def synced(admin, make_org, vendors):  # noqa: F811
    org, i, v = setup_rmm(
        admin,
        make_org,
        vendors,
        [
            dev("1", "PC-OK", "SER-GOOD-001", end=iso(400), last_seen=ago(1)),
            dev("2", "PC-QUIET", "SER-QUIET-02", end=iso(-5), last_seen=ago(20)),
            dev("3", "PC-NEVER", "SER-NEVER-03"),
        ],
    )
    run_sync(i["id"])
    return org, i, v


def add_hudu(admin, vendors, org, assets):  # noqa: F811
    h = connect(admin, HUDU)
    v = vendors[h["id"]]
    v.clients, v.assets = {"c": org["name"]}, {"c": assets}
    m = admin.post(f"/api/v1/integrations/{h['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{h['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    run_sync(h["id"])


def test_counts_silent_and_expired_devices(admin, synced):
    o = overview(admin)
    assert o["rmm_connected"] is True and o["rmm_stale"] is False
    t = o["totals"]
    assert (t["devices"], t["managed"], t["silent"], t["unmanaged"]) == (3, 3, 1, 0)
    assert (t["warranty"], t["warranty_unknown"], t["alerts"]) == (1, 1, 0)
    assert [r["asset_name"] for r in findings(admin, check="silent")] == ["PC-QUIET"]


def test_a_dead_sync_reports_stale_instead_of_silent_devices(admin, synced, owner):
    owner.execute(text("UPDATE asset_sources SET last_seen_at = last_seen_at - interval '19 days'"))
    owner.execute(text("UPDATE integrations SET last_sync_at = now() - interval '19 days'"))
    o = overview(admin)
    assert o["rmm_stale"] is True
    assert o["totals"]["silent"] == 0  # PC-QUIET was 1 day old at that sync


def test_devices_without_our_agent_exclude_network_gear(admin, synced, vendors):  # noqa: F811
    add_hudu(
        admin,
        vendors,
        synced[0],
        [
            dev("h1", "SRV-DOC", "SER-HUDU-001", kind="server"),
            dev("h2", "SWITCH", "SER-HUDU-002", kind="network"),
            dev("h3", "PC-OK", "SER-GOOD-001"),  # the same machine the RMM manages
        ],
    )
    o = overview(admin)
    assert (o["totals"]["devices"], o["totals"]["managed"]) == (5, 3)
    rows = findings(admin, check="unmanaged")
    assert [r["asset_name"] for r in rows] == ["SRV-DOC"] and rows[0]["rmm_device_id"] is None


def test_without_an_rmm_the_agent_checks_are_not_measured(admin, synced):
    admin.patch(f"/api/v1/integrations/{synced[1]['id']}", json={"enabled": False})
    o = overview(admin)
    assert o["rmm_connected"] is False and o["rmm_stale"] is False
    for key in ("managed", "alerts", "os", "os_ending", "os_unknown", "silent", "unmanaged"):
        assert o["totals"][key] is None and o["clients"][0][key] is None
    assert o["totals"]["warranty"] == 1
    assert {r["check"] for r in findings(admin)} == {"warranty"}


def set_os(owner, name, version, family="windows"):
    owner.execute(
        text(
            "UPDATE asset_sources s SET data = s.data || jsonb_build_object('os_family', "
            "CAST(:f AS text), 'os_version', CAST(:v AS text)) "
            "FROM assets a WHERE a.id = s.asset_id AND a.name = :n"
        ),
        {"f": family, "v": version, "n": name},
    )


def test_os_is_not_measured_until_the_rmm_reports_it(admin, synced):
    t = overview(admin)["totals"]
    assert (t["os"], t["os_ending"], t["os_unknown"]) == (None, None, 3)


def test_unsupported_and_soon_unsupported_windows(admin, synced, owner, monkeypatch):
    soon = {26100: (biz_today() - timedelta(days=1), biz_today() + timedelta(days=30))}
    monkeypatch.setattr(os_support, "_CLIENT", soon)
    set_os(owner, "PC-OK", "Windows 10 Pro 24H2 (build 26100)")
    set_os(owner, "PC-QUIET", "Windows 10 Enterprise 24H2 (build 26100)")
    set_os(owner, "PC-NEVER", "Debian 13", family="linux")
    t = overview(admin)["totals"]
    assert (t["os"], t["os_ending"], t["os_unknown"]) == (1, 1, 1)
    ended = findings(admin, check="os")
    assert [r["asset_name"] for r in ended] == ["PC-OK"]
    assert ended[0]["os_version"] == "Windows 10 Pro 24H2 (build 26100)"
    assert ended[0]["os_ends"] == iso(-1)
    assert [r["asset_name"] for r in findings(admin, check="os_ending")] == ["PC-QUIET"]


def test_support_lasts_through_its_last_day(admin, synced, owner, monkeypatch):
    monkeypatch.setattr(os_support, "_CLIENT", {26100: (biz_today(), biz_today())})
    set_os(owner, "PC-OK", "Windows 10 Pro 24H2 (build 26100)")
    t = overview(admin)["totals"]
    assert (t["os"], t["os_ending"]) == (0, 1)


def test_open_alerts_link_to_their_ticket_and_retired_devices_drop_out(admin, synced, owner):
    org, i, v = synced
    configure(admin, i["id"])
    v.alerts = [alert("1", severity="CRITICAL", message="Disk failing")]
    poll(i["id"])
    row = findings(admin, check="alerts")[0]
    assert (row["severity"], row["message"]) == ("CRITICAL", "Disk failing")
    assert row["ticket_id"] and row["rmm_device_id"] == "1"
    owner.execute(text("UPDATE assets SET retired_at = now() WHERE name = 'PC-OK'"))
    assert overview(admin)["totals"]["alerts"] == 0


def test_corrected_warranty_dates_are_used(admin, synced):
    row = findings(admin, check="warranty")[0]
    admin.put(
        f"/api/v1/assets/{row['asset_id']}/overrides/warranty_end",
        json={"value": iso(500), "reason": "renewed"},
    )
    assert findings(admin, check="warranty") == []


def test_filters_by_client_and_lists_clients_with_no_devices(admin, synced, make_org):
    empty = make_org("Empty Co")
    o = overview(admin)
    assert [(c["organization_name"], c["devices"]) for c in o["clients"]] == [
        ("Acme Corp", 3),
        ("Empty Co", 0),
    ]
    assert overview(admin, organization_id=empty["id"])["totals"]["devices"] == 0
    assert findings(admin, organization_id=empty["id"]) == []
    admin.patch(f"/api/v1/organizations/{synced[0]['id']}", json={"status": "inactive"})
    assert [c["organization_name"] for c in overview(admin)["clients"]] == ["Empty Co"]


def test_bad_filters(admin):
    assert admin.get("/api/v1/security/overview?organization_id=999").status_code == 404
    assert admin.get("/api/v1/security/findings?organization_id=999").status_code == 404
    assert admin.get("/api/v1/security/findings?check=bogus").status_code == 409


def test_every_staff_role_can_read_and_signed_out_cannot(login, anon):
    for path in ("/api/v1/security/overview", "/api/v1/security/findings"):
        assert anon.get(path).status_code == 401
    for role in ("admin", "manager", "tech", "billing", "read_only"):
        assert login(role).get("/api/v1/security/overview").status_code == 200
