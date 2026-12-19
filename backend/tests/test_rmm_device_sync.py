"""Custom RMM devices sync into assets: auto client mapping, de-duplication, retirement."""

from sqlalchemy import text

from tests.test_asset_sync import RMM, assets_of, setup_ninja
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


def test_a_ninjaone_asset_with_the_same_hostname_merges_and_rmm_wins(
    admin,
    make_org,
    vendors,  # noqa: F811
    owner,
):
    org, ninja, _ = setup_ninja(admin, make_org, vendors, [dev("1", "pc-1", serial=None)])
    link(owner, org)
    rmm = connect_rmm(admin, vendors, [rmm_dev("d1", "PC-1")])
    run_sync(ninja["id"])
    run_sync(rmm["id"])
    [row] = assets_of(admin, org)
    assert row["name"] == "PC-1"
    assert len(admin.get(f"/api/v1/assets/{row['id']}").json()["sources"]) == 2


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
