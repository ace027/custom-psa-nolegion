"""Custom RMM devices sync into assets: auto client mapping, de-duplication, retirement."""

import pytest
from sqlalchemy import text

from tests.test_asset_sync import RMM, assets_of
from tests.test_integrations import connect
from tests.vendorfakes import dev, run_sync, vendors  # noqa: F401

CID = "aaaaaaaa-0000-0000-0000-000000000001"


def link(owner, org, cid=CID):
    owner.execute(
        text("UPDATE organizations SET rmm_client_id = :c WHERE id = :i"),
        {"c": cid, "i": org["id"]},
    )


def rmm_dev(ext, name="PC-R"):
    return dev(ext, name, serial=None, manufacturer=None, model=None)


def connect_rmm(admin, vendors, devices, cid=CID):  # noqa: F811
    i = connect(admin, RMM)
    vendors[i["id"]].assets = {cid: devices}
    return i


def test_devices_of_a_linked_org_become_rmm_assets(admin, make_org, vendors, owner):  # noqa: F811
    org = make_org("Acme Corp")
    link(owner, org)
    i = connect_rmm(admin, vendors, [rmm_dev("d1", "PC-1"), rmm_dev("d2", "PC-2")])
    run = run_sync(i["id"])
    assert run["status"] == "ok" and run["added"] == 2 and run["clients_synced"] == 1
    assert {(a["name"], a["source"]) for a in assets_of(admin, org)} == {
        ("PC-1", "rmm"),
        ("PC-2", "rmm"),
    }
    ext = owner.execute(text("SELECT external_id FROM asset_sources ORDER BY 1")).scalars().all()
    assert ext == ["d1", "d2"]
    m = owner.execute(
        text("SELECT psa_organization_id, ignored, external_id FROM integration_client_maps")
    ).one()
    assert (m.psa_organization_id, m.ignored, m.external_id) == (org["id"], False, CID)
    again = run_sync(i["id"])
    assert (again["added"], again["changed"], again["retired"]) == (0, 0, 0)


def test_rmm_is_due_and_sync_now_is_accepted(admin, vendors):  # noqa: F811
    from app import db as dbmod
    from app.asset_sync import due
    from app.deps import Ctx
    from app.scope import Scope

    i = connect_rmm(admin, vendors, [])
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        assert [x.id for x in due(Ctx(db=db, user=None, scope=Scope.all()))] == [i["id"]]
    assert admin.post(f"/api/v1/integrations/{i['id']}/sync").status_code == 200


def test_an_unlinked_org_gets_no_map_and_no_assets(admin, make_org, vendors, owner):  # noqa: F811
    org = make_org("Acme Corp")
    i = connect_rmm(admin, vendors, [rmm_dev("d1")])
    run = run_sync(i["id"])
    assert run["status"] == "ok" and run["clients_synced"] == 0
    assert owner.execute(text("SELECT count(*) FROM integration_client_maps")).scalar() == 0
    assert assets_of(admin, org) == []


def test_a_device_missing_from_a_later_sync_is_retired(admin, make_org, vendors, owner):  # noqa: F811
    org = make_org("Acme Corp")
    link(owner, org)
    i = connect_rmm(admin, vendors, [rmm_dev("d1", "PC-1"), rmm_dev("d2", "PC-2")])
    run_sync(i["id"])
    vendors[i["id"]].assets[CID] = [rmm_dev("d1", "PC-1")]
    owner.execute(text("UPDATE asset_sources SET last_seen_at = now() - interval '40 days'"))
    run = run_sync(i["id"])
    assert run["retired"] == 1
    retired = owner.execute(text("SELECT name FROM assets WHERE retired_at IS NOT NULL")).scalars()
    assert list(retired) == ["PC-2"]


def test_an_archived_org_stops_syncing(admin, make_org, vendors, owner):  # noqa: F811
    org = make_org("Acme Corp")
    link(owner, org)
    i = connect_rmm(admin, vendors, [rmm_dev("d1", "PC-1")])
    run_sync(i["id"])
    owner.execute(
        text("UPDATE organizations SET archived_at = now() WHERE id = :i"), {"i": org["id"]}
    )
    vendors[i["id"]].assets[CID] = [rmm_dev("d1", "PC-1"), rmm_dev("d9", "PC-9")]
    run = run_sync(i["id"])
    assert run["clients_synced"] == 0 and run["added"] == 0
    m = owner.execute(text("SELECT psa_organization_id FROM integration_client_maps")).one()
    assert m.psa_organization_id is None
    assert owner.execute(text("SELECT count(*) FROM asset_sources")).scalar() == 1


def state_dev(ext, status="online", name="PC-1", serial=None):
    return dev(
        ext,
        name,
        serial=serial,
        manufacturer=None,
        model=None,
        extra={"status": status, "agent_status": "online"},
    )


def states(owner):
    """(asset name, retired, external ids of its sources) for every asset."""
    q = (
        "SELECT a.name, a.retired_at IS NOT NULL, "
        "array_agg(s.external_id ORDER BY s.external_id) "
        "FROM assets a LEFT JOIN asset_sources s ON s.asset_id = a.id GROUP BY a.id ORDER BY a.id"
    )
    return [tuple(r) for r in owner.execute(text(q))]


@pytest.mark.parametrize("status", ["rejected", "merged", "archived"])
@pytest.mark.parametrize("dup_first", [True, False])
def test_a_removed_duplicate_sharing_the_asset_leaves_it_current(
    admin,
    make_org,
    vendors,
    owner,
    status,
    dup_first,  # noqa: F811
):
    link(owner, make_org("Acme Corp"))
    pair = [state_dev("d1", serial="SN-ABCD-1234"), state_dev("d2", serial="SN-ABCD-1234")]
    i = connect_rmm(admin, vendors, pair)
    run_sync(i["id"])
    assert states(owner) == [("PC-1", False, ["d1", "d2"])]
    records = [state_dev("d2", status, serial="SN-ABCD-1234"), pair[0]]
    vendors[i["id"]].assets[CID] = records if dup_first else records[::-1]
    assert run_sync(i["id"])["status"] == "ok"
    assert states(owner) == [("PC-1", False, ["d1"])]
    again = run_sync(i["id"])
    assert (again["added"], again["changed"], again["retired"]) == (0, 0, 0)
    assert states(owner) == [("PC-1", False, ["d1"])]


@pytest.mark.parametrize("dup_first", [True, False])
def test_a_new_original_attaching_in_the_same_sync_keeps_the_asset(
    admin,
    make_org,
    vendors,
    owner,
    dup_first,  # noqa: F811
):
    link(owner, make_org("Acme Corp"))
    i = connect_rmm(admin, vendors, [state_dev("d2", serial="SN-ABCD-1234")])
    run_sync(i["id"])
    records = [
        state_dev("d2", "merged", serial="SN-ABCD-1234"),
        state_dev("d1", serial="SN-ABCD-1234"),
    ]
    vendors[i["id"]].assets[CID] = records if dup_first else records[::-1]
    run_sync(i["id"])
    assert states(owner) == [("PC-1", False, ["d1"])]


@pytest.mark.parametrize("status", ["rejected", "merged", "archived"])
@pytest.mark.parametrize("dup_first", [True, False])
def test_a_removed_duplicate_with_its_own_asset_is_retired(
    admin,
    make_org,
    vendors,
    owner,
    status,
    dup_first,  # noqa: F811
):
    link(owner, make_org("Acme Corp"))
    i = connect_rmm(admin, vendors, [state_dev("d1"), state_dev("d2")])
    run_sync(i["id"])
    records = [state_dev("d2", status), state_dev("d1")]
    vendors[i["id"]].assets[CID] = records if dup_first else records[::-1]
    run_sync(i["id"])
    assert sorted(states(owner)) == [("PC-1", False, ["d1"]), ("PC-1", True, ["d2"])]


@pytest.mark.parametrize("status", ["rejected", "merged", "archived"])
@pytest.mark.parametrize("dup_first", [True, False])
def test_a_never_synced_removed_device_creates_and_matches_nothing(
    admin,
    make_org,
    vendors,
    owner,
    status,
    dup_first,  # noqa: F811
):
    link(owner, make_org("Acme Corp"))
    records = [
        state_dev("d2", status, serial="SN-ABCD-1234"),
        state_dev("d1", serial="SN-ABCD-1234"),
        state_dev("d3", status, name="PC-OLD"),
    ]
    i = connect_rmm(admin, vendors, records if dup_first else records[::-1])
    run = run_sync(i["id"])
    assert run["status"] == "ok" and run["added"] == 1
    assert states(owner) == [("PC-1", False, ["d1"])]


def test_a_device_listed_both_live_and_merged_counts_as_merged(
    admin,
    make_org,
    vendors,
    owner,  # noqa: F811
):
    link(owner, make_org("Acme Corp"))
    i = connect_rmm(admin, vendors, [state_dev("d1")])
    run_sync(i["id"])
    vendors[i["id"]].assets[CID] = [state_dev("d1"), state_dev("d1", "merged")]
    run_sync(i["id"])
    assert states(owner) == [("PC-1", True, ["d1"])]


def test_a_sync_keeps_what_the_rmm_reports_about_the_device(admin, make_org, vendors, owner):  # noqa: F811
    link(owner, make_org("Acme Corp"))
    reported = {
        "os_family": "windows",
        "os_version": "11",
        "status": "active",
        "agent_status": "active",
        "agent_version": "1.4.0",
        "offline_since": None,
    }
    record = rmm_dev("d1", "PC-1")
    record.extra = {**reported, "site_id": "s1"}
    i = connect_rmm(admin, vendors, [record])
    run_sync(i["id"])
    data = owner.execute(text("SELECT data FROM asset_sources")).scalar_one()
    assert {k: data.get(k) for k in reported} == reported and "site_id" not in data
    record.extra["offline_since"] = "2026-01-02T03:05:00Z"
    assert run_sync(i["id"])["changed"] == 1
    data = owner.execute(text("SELECT data FROM asset_sources")).scalar_one()
    assert data["offline_since"] == "2026-01-02T03:05:00Z"
