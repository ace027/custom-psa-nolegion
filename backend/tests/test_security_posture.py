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
    assert (t["warranty"], t["warranty_unknown"], t["alerts"]) == (1, 1, None)
    assert t["silent_unknown"] == 1  # PC-NEVER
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


def test_the_os_the_rmm_syncs_is_what_the_check_reads(admin, synced):
    _, i, v = synced
    device = dev("1", "PC-OK", "SER-GOOD-001", last_seen=ago(1))
    device.extra = {
        "os_family": "windows",
        "os_version": "Windows Server 2012 R2 Standard  (build 9600)",
        "status": "active",
        "agent_status": "active",
    }
    v.assets["7"] = [device]
    run_sync(i["id"])
    assert [r["asset_name"] for r in findings(admin, check="os")] == ["PC-OK"]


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


def test_alerts_are_not_measured_while_alerts_are_off(admin, synced):
    _, i, v = synced
    configure(admin, i["id"])
    v.alerts = [alert("1", severity="CRITICAL")]
    poll(i["id"])
    o = overview(admin)
    assert (o["alerts_on"], o["alert_min_severity"], o["totals"]["alerts"]) == (True, "MODERATE", 1)
    configure(admin, i["id"], alerts_enabled=False)
    o = overview(admin)
    assert (o["alerts_on"], o["totals"]["alerts"], o["clients"][0]["alerts"]) == (False, None, None)
    assert findings(admin, check="alerts") == []


def test_an_rmm_that_never_finished_a_sync_is_not_measured(admin, make_org, vendors):  # noqa: F811
    org, i, v = setup_rmm(admin, make_org, vendors, [dev("1", "PC-1", "SER-ONE-0001")])
    configure(admin, i["id"])
    add_hudu(admin, vendors, org, [dev("h1", "SRV-DOC", "SER-HUDU-001", kind="server")])
    v.fail_clients = True
    run_sync(i["id"])
    o = overview(admin)
    assert (o["rmm_connected"], o["rmm_measured"], o["rmm_stale"]) == (True, False, False)
    assert o["totals"]["devices"] == 1
    for key in ("managed", "alerts", "os", "os_ending", "silent", "silent_unknown", "unmanaged"):
        assert o["totals"][key] is None, key
    assert findings(admin) == []


def test_a_client_with_nothing_the_check_can_look_at_is_not_measured(
    admin, synced, vendors, make_org
):  # noqa: F811
    configure(admin, synced[1]["id"])
    other = make_org("Paper Co")
    add_hudu(admin, vendors, other, [dev("h1", "SRV-DOC", "SER-HUDU-001", kind="server")])
    c = next(c for c in overview(admin)["clients"] if c["organization_name"] == "Paper Co")
    assert (c["managed"], c["unmanaged"], c["warranty_unknown"]) == (0, 1, 1)
    assert (c["alerts"], c["os"], c["silent"], c["warranty"]) == (None, None, None, None)


def test_a_client_whose_part_of_the_sync_keeps_failing_is_marked_old(admin, synced, owner):
    assert overview(admin)["clients"][0]["rmm_stale"] is False
    owner.execute(text("UPDATE asset_sources SET last_seen_at = last_seen_at - interval '3 days'"))
    o = overview(admin)
    assert o["rmm_stale"] is False and o["clients"][0]["rmm_stale"] is True


def test_each_client_lists_only_its_own_problems(admin, synced, vendors, make_org):  # noqa: F811
    org, i, v = synced
    configure(admin, i["id"])
    other = make_org("Beta LLC")
    v.clients["8"] = "Beta LLC"
    v.assets["8"] = [dev("9", "BETA-PC", "SER-BETA-009", end=iso(-1), last_seen=ago(30))]
    m = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()
    m = next(x for x in m if x["external_id"] == "8")
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{m['id']}", json={"organization_id": other["id"]}
    )
    run_sync(i["id"])
    v.alerts = [alert("1"), alert("9")]
    poll(i["id"])
    mine = findings(admin, organization_id=org["id"])
    theirs = findings(admin, organization_id=other["id"])
    assert {r["asset_name"] for r in mine} == {"PC-OK", "PC-QUIET"}
    assert {(r["check"], r["asset_name"]) for r in theirs} == {
        ("alerts", "BETA-PC"),
        ("silent", "BETA-PC"),
        ("warranty", "BETA-PC"),
    }
    assert len(findings(admin)) == len(mine) + len(theirs)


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
