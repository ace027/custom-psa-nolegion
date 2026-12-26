"""The sync: idempotent, non-destructive, de-duplicating, and respectful of manual corrections."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from tests.conftest import biz_today
from tests.test_integrations import connect
from tests.vendorfakes import HUDU, dev, run_sync, vendors  # noqa: F401


def setup_rmm(admin, make_org, vendors, assets, name="Acme Corp"):  # noqa: F811
    org = make_org(name)
    i = connect(admin)
    v = vendors[i["id"]]
    v.clients = {"7": name}
    v.assets = {"7": assets}
    m = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    return org, i, v


# shortcut: alias for test_rmm_alerts*.py (outside this plan); drop when they import setup_rmm.


def assets_of(admin, org, **q):
    r = admin.get(f"/api/v1/organizations/{org['id']}/assets", params=q)
    assert r.status_code == 200, r.text
    return r.json()


def iso(days):
    return (biz_today() + timedelta(days=days)).isoformat()


def test_first_sync_creates_assets_with_derived_warranty_status(admin, make_org, vendors):  # noqa: F811
    org, i, _ = setup_rmm(
        admin,
        make_org,
        vendors,
        [
            dev("1", "PC-OLD", "SER-OLD-0001", end=iso(-5)),
            dev("2", "PC-SOON", "SER-SOON-002", end=iso(20)),
            dev("3", "PC-60", "SER-SIXT-003", end=iso(50)),
            dev("4", "PC-90", "SER-NINE-004", end=iso(80)),
            dev("5", "PC-OK", "SER-GOOD-005", end=iso(400)),
            dev("6", "PC-NONE", "SER-NONE-006"),
        ],
    )
    run = run_sync(i["id"])
    assert run["status"] == "ok" and run["added"] == 6 and run["clients_synced"] == 1
    got = {a["name"]: a["warranty_status"] for a in assets_of(admin, org)}
    assert got == {
        "PC-OLD": "expired",
        "PC-SOON": "expiring_30",
        "PC-60": "expiring_60",
        "PC-90": "expiring_90",
        "PC-OK": "in_warranty",
        "PC-NONE": "unknown",
    }


def test_a_repeat_sync_changes_nothing(admin, make_org, vendors, owner):  # noqa: F811
    org, i, _ = setup_rmm(
        admin, make_org, vendors, [dev("1", end=iso(100)), dev("2", "PC-2", "SER-TWO-0002")]
    )
    run_sync(i["id"])
    before = owner.execute(
        text("SELECT id, name, serial, warranty_end FROM assets ORDER BY id")
    ).all()
    again = run_sync(i["id"])
    assert (again["added"], again["changed"], again["retired"]) == (0, 0, 0)
    assert (
        owner.execute(text("SELECT id, name, serial, warranty_end FROM assets ORDER BY id")).all()
        == before
    )
    assert owner.execute(text("SELECT count(*) FROM asset_sources")).scalar() == 2


def test_a_vendor_change_updates_the_asset_and_is_audited(admin, make_org, vendors, owner):  # noqa: F811
    org, i, v = setup_rmm(admin, make_org, vendors, [dev("1", end=iso(100))])
    run_sync(i["id"])
    v.assets["7"] = [dev("1", end=iso(500))]
    run = run_sync(i["id"])
    assert run["changed"] == 1
    assert assets_of(admin, org)[0]["warranty_end"] == iso(500)
    row = owner.execute(
        text("SELECT before, after FROM audit_log WHERE action='asset.warranty_changed'")
    ).one()
    assert row.before["warranty_end"] == iso(100) and row.after["warranty_end"] == iso(500)


def test_failed_sync_changes_nothing_and_shows_a_clear_error(admin, make_org, vendors):  # noqa: F811
    org, i, v = setup_rmm(admin, make_org, vendors, [dev("1", end=iso(100))])
    run_sync(i["id"])
    v.fail_clients = True
    run = run_sync(i["id"])
    assert run["status"] == "failed" and "down" in run["error"]
    assert [a["name"] for a in assets_of(admin, org)] == ["PC-1"]
    state = admin.get("/api/v1/integrations").json()[0]
    assert state["status"] == "error" and state["last_error"]


def test_a_client_that_fails_is_left_alone_while_others_sync(admin, make_org, vendors, owner):  # noqa: F811
    org_a, i, v = setup_rmm(admin, make_org, vendors, [dev("1")])
    org_b = make_org("Globex")
    v.clients["8"] = "Globex"
    v.assets["8"] = [dev("9", "G-PC", "SER-GLOB-0009")]
    rows = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()
    gid = next(r["id"] for r in rows if r["external_id"] == "8")
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{gid}", json={"organization_id": org_b["id"]}
    )
    run_sync(i["id"])
    v.fail_assets = {"7"}
    v.assets["7"] = []  # would look like "everything gone" if it were trusted
    v.assets["8"].append(dev("10", "G-PC2", "SER-GLOB-0010"))
    run = run_sync(i["id"])
    assert run["status"] == "partial" and run["clients_failed"] == 1 and run["added"] == 1
    assert len(assets_of(admin, org_a)) == 1 and len(assets_of(admin, org_b)) == 2


def test_vanished_devices_are_retired_after_the_grace_period_not_deleted(
    admin, make_org, vendors, owner
):  # noqa: F811
    org, i, v = setup_rmm(admin, make_org, vendors, [dev("1"), dev("2", "PC-2", "SER-TWO-0002")])
    run_sync(i["id"])
    v.assets["7"] = [dev("1")]
    assert run_sync(i["id"])["retired"] == 0  # just missing, still inside the grace period
    owner.execute(
        text(
            "UPDATE asset_sources SET last_seen_at = now() - interval '40 days' "
            "WHERE external_id = '2'"
        )
    )
    assert run_sync(i["id"])["retired"] == 1
    assert [a["name"] for a in assets_of(admin, org)] == ["PC-1"]
    assert {a["name"] for a in assets_of(admin, org, include_retired=True)} == {"PC-1", "PC-2"}
    assert owner.execute(text("SELECT count(*) FROM assets")).scalar() == 2  # never deleted
    v.assets["7"] = [dev("1"), dev("2", "PC-2", "SER-TWO-0002")]  # it comes back
    run_sync(i["id"])
    assert {a["name"] for a in assets_of(admin, org)} == {"PC-1", "PC-2"}


def test_unmapped_and_ignored_clients_are_never_synced(admin, make_org, vendors, owner):  # noqa: F811
    make_org("Acme Corp")
    i = connect(admin)
    v = vendors[i["id"]]
    v.clients = {"7": "Acme Corp", "8": "Ignored Inc"}
    v.assets = {"7": [dev("1")], "8": [dev("2", "X", "SER-IGNO-0002")]}
    rows = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()
    ig = next(r for r in rows if r["external_id"] == "8")
    admin.put(f"/api/v1/integrations/{i['id']}/clients/{ig['id']}", json={"ignored": True})
    run = run_sync(i["id"])
    assert (
        run["clients_synced"] == 0
        and owner.execute(text("SELECT count(*) FROM assets")).scalar() == 0
    )


def test_same_serial_in_both_systems_merges_with_two_sources(admin, make_org, vendors, owner):  # noqa: F811
    org, rmm, nv = setup_rmm(
        admin, make_org, vendors, [dev("1", "pc-1", "SN-ABCD-1234", end=iso(100))]
    )
    hudu = connect(admin, HUDU)
    hv = vendors[hudu["id"]]
    hv.clients = {"H1": "Acme Corp"}
    hv.assets = {"H1": [dev("a9", "PC-1 (hudu)", "sn abcd 1234", end=iso(100))]}
    m = admin.post(f"/api/v1/integrations/{hudu['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{hudu['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    rows = assets_of(admin, org)
    assert len(rows) == 1 and rows[0]["conflict"] is False
    assert len(admin.get(f"/api/v1/assets/{rows[0]['id']}").json()["sources"]) == 2


def test_disagreeing_warranty_dates_are_flagged_not_silently_resolved(admin, make_org, vendors):  # noqa: F811
    org, rmm, nv = setup_rmm(admin, make_org, vendors, [dev("1", end=iso(100))])
    hudu = connect(admin, HUDU)
    vendors[hudu["id"]].clients = {"H1": "Acme Corp"}
    vendors[hudu["id"]].assets = {"H1": [dev("a9", "PC-1", "SN-ABCD-1234", end=iso(300))]}
    m = admin.post(f"/api/v1/integrations/{hudu['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{hudu['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    row = assets_of(admin, org)[0]
    assert row["conflict"] is True
    assert row["warranty_end"] == iso(100)  # the RMM owns computers


def test_network_gear_takes_its_values_from_hudu_first(admin, make_org, vendors):  # noqa: F811
    org, rmm, nv = setup_rmm(
        admin, make_org, vendors, [dev("1", "sw-core", "SW-CORE-0001", kind="other", end=iso(100))]
    )
    hudu = connect(admin, HUDU)
    vendors[hudu["id"]].clients = {"H1": "Acme Corp"}
    vendors[hudu["id"]].assets = {
        "H1": [dev("a9", "Core Switch", "SW-CORE-0001", kind="network", end=iso(900))]
    }
    m = admin.post(f"/api/v1/integrations/{hudu['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{hudu['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    row = assets_of(admin, org)[0]
    assert row["kind"] == "network" and row["name"] == "Core Switch"
    assert row["warranty_end"] == iso(900)


def test_junk_serials_never_merge_unrelated_devices(admin, make_org, vendors):  # noqa: F811
    org, i, _ = setup_rmm(
        admin,
        make_org,
        vendors,
        [
            dev("1", "A", "To Be Filled By O.E.M."),
            dev("2", "B", "To Be Filled By O.E.M."),
            dev("3", "C", "0"),
            dev("4", "D", "0"),
        ],
    )
    run_sync(i["id"])
    assert len(assets_of(admin, org)) == 4


def test_hostname_fallback_only_when_a_serial_is_missing(admin, make_org, vendors):  # noqa: F811
    org, rmm, _ = setup_rmm(admin, make_org, vendors, [dev("1", "FILE-SRV", None, kind="server")])
    hudu = connect(admin, HUDU)
    vendors[hudu["id"]].clients = {"H1": "Acme Corp"}
    vendors[hudu["id"]].assets = {
        "H1": [
            dev(
                "a1", "file-srv", "SRV-FILE-0001", kind="server"
            ),  # no serial on the other side: merge
            dev("a2", "FILE-SRV", "SRV-FILE-0002", kind="server"),  # serial on both and they differ
        ]
    }
    m = admin.post(f"/api/v1/integrations/{hudu['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{hudu['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    assert len(assets_of(admin, org)) == 2


def test_same_serial_in_two_clients_stays_two_assets(admin, make_org, vendors):  # noqa: F811
    org_a, i, v = setup_rmm(admin, make_org, vendors, [dev("1")])
    org_b = make_org("Globex")
    v.clients["8"] = "Globex"
    v.assets["8"] = [dev("2")]  # same serial, different client
    rows = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()
    gid = next(r["id"] for r in rows if r["external_id"] == "8")
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{gid}", json={"organization_id": org_b["id"]}
    )
    run_sync(i["id"])
    assert len(assets_of(admin, org_a)) == 1 and len(assets_of(admin, org_b)) == 1


def test_override_wins_survives_sync_and_can_be_removed(admin, make_org, vendors, owner):  # noqa: F811
    org, i, v = setup_rmm(admin, make_org, vendors, [dev("1", end=iso(-10))])
    run_sync(i["id"])
    a = assets_of(admin, org)[0]
    assert a["warranty_status"] == "expired"
    r = admin.put(
        f"/api/v1/assets/{a['id']}/overrides/warranty_end",
        json={"value": iso(200), "reason": "Extended warranty per invoice 4471"},
    )
    assert r.status_code == 200 and r.json()["warranty_status"] == "in_warranty"
    v.assets["7"] = [dev("1", end=iso(-3))]  # the vendor still has it wrong
    run_sync(i["id"])
    row = assets_of(admin, org)[0]
    assert row["warranty_end"] == iso(200) and row["warranty_overridden"] is True
    assert admin.get(f"/api/v1/assets/{a['id']}").json()["sources"][0]["data"][
        "warranty_end"
    ] == iso(-3)
    gone = admin.delete(f"/api/v1/assets/{a['id']}/overrides/warranty_end")
    assert gone.status_code == 200 and gone.json()["warranty_end"] == iso(-3)
    actions = [r[0] for r in owner.execute(text("SELECT action FROM audit_log ORDER BY id"))]
    assert "asset.override_set" in actions and "asset.override_cleared" in actions


def test_override_needs_a_reason_and_a_known_field(admin, make_org, vendors):  # noqa: F811
    org, i, _ = setup_rmm(admin, make_org, vendors, [dev("1")])
    run_sync(i["id"])
    a = assets_of(admin, org)[0]
    url = f"/api/v1/assets/{a['id']}/overrides"
    assert (
        admin.put(f"{url}/warranty_end", json={"value": iso(5), "reason": "  "}).status_code == 409
    )
    assert admin.put(f"{url}/serial", json={"value": iso(5), "reason": "x"}).status_code == 409
    assert admin.delete(f"{url}/warranty_end").status_code == 404
    assert (
        admin.put(
            "/api/v1/assets/999/overrides/warranty_end", json={"value": iso(5), "reason": "x"}
        ).status_code
        == 404
    )


def test_remapping_a_vendor_client_moves_its_devices(admin, make_org, vendors):  # noqa: F811
    org_a, i, v = setup_rmm(admin, make_org, vendors, [dev("1")])
    org_b = make_org("Globex")
    run_sync(i["id"])
    m = admin.get(f"/api/v1/integrations/{i['id']}/clients").json()[0]
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{m['id']}", json={"organization_id": org_b["id"]}
    )
    run_sync(i["id"])
    assert len(assets_of(admin, org_b)) == 1


def test_due_logic_respects_interval_and_sync_now(admin, make_org, vendors, owner):  # noqa: F811
    from app import db as dbmod
    from app.asset_sync import due
    from app.deps import Ctx
    from app.scope import Scope

    org, i, _ = setup_rmm(admin, make_org, vendors, [dev("1")])

    def due_ids():
        with dbmod.new_session() as db:
            dbmod.set_org_scope(db, "all")
            return [x.id for x in due(Ctx(db=db, user=None, scope=Scope.all()))]

    assert due_ids() == [i["id"]]  # never synced
    run_sync(i["id"])
    assert due_ids() == []
    admin.post(f"/api/v1/integrations/{i['id']}/sync")
    assert due_ids() == [i["id"]]  # "sync now"
    run_sync(i["id"])
    assert due_ids() == []
    owner.execute(text("UPDATE integrations SET last_sync_at = now() - interval '7 hours'"))
    owner.execute(text("UPDATE sync_runs SET started_at = now() - interval '7 hours'"))
    assert due_ids() == [i["id"]]
    admin.patch(f"/api/v1/integrations/{i['id']}", json={"enabled": False})
    assert due_ids() == []


RMM = {
    "kind": "rmm",
    "name": "Custom RMM",
    "base_url": "https://rmm.example.com",
    "credentials": {
        "tenant_id": "11111111-2222-3333-4444-555555555555",
        "client_id": "66666666-7777-8888-9999-000000000000",
        "client_secret": "rmm-secret",
    },
    "config": {"app_id_uri": "api://x"},
}


def test_an_enabled_custom_rmm_is_scheduled_and_accepts_sync_now(admin):
    from app import db as dbmod
    from app.asset_sync import due
    from app.deps import Ctx
    from app.scope import Scope

    i = connect(admin, RMM)
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        assert [x.id for x in due(Ctx(db=db, user=None, scope=Scope.all()))] == [i["id"]]
    assert admin.post(f"/api/v1/integrations/{i['id']}/sync").status_code == 200


def map_client(admin, vendors, org, body, assets):  # noqa: F811 (vendors is the fixture value)
    i = connect(admin, body)
    vendors[i["id"]].clients = {"R1": org["name"]}
    vendors[i["id"]].assets = {"R1": assets}
    m = admin.post(f"/api/v1/integrations/{i['id']}/clients/refresh").json()[0]
    admin.put(
        f"/api/v1/integrations/{i['id']}/clients/{m['id']}", json={"organization_id": org["id"]}
    )
    return i


def test_custom_rmm_assets_are_sourced_rmm(admin, make_org, vendors):  # noqa: F811
    org = make_org("Acme Corp")
    i = map_client(admin, vendors, org, RMM, [dev("r1", "PC-R", "SN-RMM-00001")])
    run_sync(i["id"])
    [row] = assets_of(admin, org)
    assert row["source"] == "rmm" and row["name"] == "PC-R"


def test_network_gear_still_prefers_hudu_over_custom_rmm(admin, make_org, vendors):  # noqa: F811
    org = make_org("Acme Corp")
    rmm = map_client(
        admin, vendors, org, RMM, [dev("r1", "sw-rmm", "SW-CORE-0001", kind="other", end=iso(100))]
    )
    hudu = map_client(
        admin,
        vendors,
        org,
        HUDU,
        [dev("h1", "Core Switch", "SW-CORE-0001", kind="network", end=iso(900))],
    )
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    [row] = assets_of(admin, org)
    assert row["kind"] == "network" and row["name"] == "Core Switch"
    assert row["warranty_end"] == iso(900)


def test_a_device_the_custom_rmm_stops_reporting_is_retired(admin, make_org, vendors, owner):  # noqa: F811
    org = make_org("Acme Corp")
    rmm = map_client(admin, vendors, org, RMM, [dev("r1", "PC-R", "SN-RMM-00001")])
    run_sync(rmm["id"])
    vendors[rmm["id"]].assets = {"R1": []}
    owner.execute(
        text(
            "UPDATE asset_sources SET last_seen_at = now() - interval '40 days' "
            "WHERE integration_id = :i"
        ),
        {"i": rmm["id"]},
    )
    assert run_sync(rmm["id"])["retired"] == 1
    assert assets_of(admin, org) == []
    assert [a["name"] for a in assets_of(admin, org, include_retired=True)] == ["PC-R"]


def test_a_revoked_rmm_agent_retires_the_asset_and_a_new_agent_restores_it(
    admin,
    make_org,
    vendors,  # noqa: F811
):
    org = make_org("Acme Corp")

    def rmm_dev(status):
        return dev("r1", "PC-R", "SN-RMM-00001", extra={"agent_status": status})

    rmm = map_client(admin, vendors, org, RMM, [rmm_dev("active")])
    run_sync(rmm["id"])
    assert len(assets_of(admin, org)) == 1
    vendors[rmm["id"]].assets = {"R1": [rmm_dev("revoked")]}
    run_sync(rmm["id"])
    assert assets_of(admin, org) == []
    vendors[rmm["id"]].assets = {"R1": [rmm_dev("active")]}
    run_sync(rmm["id"])
    assert len(assets_of(admin, org)) == 1


def test_non_rmm_devices_without_agent_status_are_never_retired_by_it(admin, make_org, vendors):  # noqa: F811
    org, i, _ = setup_rmm(admin, make_org, vendors, [dev("n1", "PC-N", "SN-RMM-0001")])
    run_sync(i["id"])
    assert len(assets_of(admin, org)) == 1


# ---- the RMM and Hudu both report a device that the RMM merged or removed (issue 48) ----


def rmm_and_hudu(admin, make_org, vendors, rmm_devices, hudu_devices):  # noqa: F811
    org = make_org("Acme Corp")
    rmm = map_client(admin, vendors, org, RMM, rmm_devices)
    hudu = map_client(admin, vendors, org, HUDU, hudu_devices)
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    return org, rmm, hudu


def rmm_dev(id_, name, status="active", agent="active", **extra):
    return dev(id_, name, None, extra={"status": status, "agent_status": agent, **extra})


def states(admin, org):
    return {
        a["name"]: (a["retired_at"] is not None, a["warranty_end"])
        for a in assets_of(admin, org, include_retired=True)
    }


@pytest.mark.parametrize("hudu_first", [False, True])
@pytest.mark.parametrize(
    ("status", "agent"), [("archived", None), ("active", "revoked"), ("rejected", None)]
)
def test_an_asset_the_rmm_removed_stays_retired_while_hudu_lists_it(
    admin,
    make_org,
    vendors,  # noqa: F811
    status,
    agent,
    hudu_first,
):
    org, rmm, hudu = rmm_and_hudu(
        admin, make_org, vendors, [rmm_dev("r1", "PC-1")], [dev("h1", "PC-1", end=iso(90))]
    )
    assert states(admin, org) == {"PC-1": (False, iso(90))}
    vendors[rmm["id"]].assets = {"R1": [rmm_dev("r1", "PC-1", status, agent)]}
    if hudu_first:
        run_sync(hudu["id"])
    run_sync(rmm["id"])
    for i in (hudu, rmm, hudu):
        assert states(admin, org) == {"PC-1": (True, iso(90))}
        run_sync(i["id"])
    assert states(admin, org) == {"PC-1": (True, iso(90))}
    # live again in the RMM: the asset comes back, and Hudu's sync leaves it so
    vendors[rmm["id"]].assets = {"R1": [rmm_dev("r1", "PC-1")]}
    run_sync(rmm["id"])
    run_sync(hudu["id"])
    assert states(admin, org) == {"PC-1": (False, iso(90))}


@pytest.mark.parametrize("hudu_first", [False, True])
def test_a_merged_duplicate_gives_its_hudu_record_to_the_original(
    admin,
    make_org,
    vendors,  # noqa: F811
    owner,
    hudu_first,
):
    org, rmm, hudu = rmm_and_hudu(
        admin,
        make_org,
        vendors,
        [rmm_dev("r1", "PC-NEW"), rmm_dev("r2", "PC-MID"), rmm_dev("r3", "PC-OLD")],
        [dev("h1", "PC-OLD", end=iso(90))],
    )
    # r3 was merged into r2, which was then merged into r1
    vendors[rmm["id"]].assets = {
        "R1": [
            rmm_dev("r1", "PC-NEW"),
            rmm_dev("r3", "PC-OLD", "merged", None, merged_into="r2"),
            rmm_dev("r2", "PC-MID", "merged", None, merged_into="r1"),
        ]
    }
    want = {"PC-NEW": (False, iso(90)), "PC-MID": (True, None), "PC-OLD": (True, None)}
    if hudu_first:
        run_sync(hudu["id"])
    run_sync(rmm["id"])
    for i in (hudu, rmm, hudu):
        assert states(admin, org) == want
        run_sync(i["id"])
    assert states(admin, org) == want
    assert owner.execute(text("SELECT count(*) FROM asset_sources")).scalar() == 4


def test_a_merge_leaves_the_originals_own_hudu_record_alone(admin, make_org, vendors, owner):  # noqa: F811
    org, rmm, hudu = rmm_and_hudu(
        admin,
        make_org,
        vendors,
        [rmm_dev("r1", "PC-NEW"), rmm_dev("r2", "PC-OLD")],
        [
            dev("h1", "PC-NEW", "SN-NEW-0001", end=iso(400)),
            dev("h2", "PC-OLD", "SN-OLD-0001", end=iso(90)),
        ],
    )
    vendors[rmm["id"]].assets = {
        "R1": [
            rmm_dev("r1", "PC-NEW"),
            rmm_dev("r2", "PC-OLD", "merged", None, merged_into="r1"),
        ]
    }
    for i in (rmm, hudu, rmm):
        run_sync(i["id"])
        assert states(admin, org) == {"PC-NEW": (False, iso(400)), "PC-OLD": (True, iso(90))}


def test_a_merge_into_an_unknown_device_or_a_loop_only_retires(admin, make_org, vendors):  # noqa: F811
    org, rmm, hudu = rmm_and_hudu(
        admin,
        make_org,
        vendors,
        [rmm_dev(f"r{n}", f"PC-{n}") for n in (1, 2, 3)],
        [dev("h1", "PC-1", end=iso(90))],
    )
    vendors[rmm["id"]].assets = {
        "R1": [
            rmm_dev("r1", "PC-1", "merged", None, merged_into="gone"),
            rmm_dev("r2", "PC-2", "merged", None, merged_into="r3"),
            rmm_dev("r3", "PC-3", "merged", None, merged_into="r2"),
        ]
    }
    for i in (rmm, hudu):
        assert run_sync(i["id"])["status"] == "ok"
        assert states(admin, org) == {
            "PC-1": (True, iso(90)),
            "PC-2": (True, None),
            "PC-3": (True, None),
        }
