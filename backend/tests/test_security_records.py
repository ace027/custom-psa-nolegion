"""Accepted risks and the daily security history."""

from datetime import timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app import worker
from app.db import new_session, set_org_scope
from tests.conftest import biz_today
from tests.test_asset_sync import iso
from tests.test_security_posture import findings, overview, synced  # noqa: F401
from tests.vendorfakes import run_sync, vendors  # noqa: F401

URL = "/api/v1/security/accepted-risks"


def accept(c, row, check="silent", reason="Spare laptop in a drawer", expires=30):
    return c.post(
        URL,
        json={
            "asset_id": row["asset_id"],
            "check": check,
            "reason": reason,
            "expires_on": iso(expires),
        },
    )


@pytest.fixture
def quiet(admin, synced):  # noqa: F811
    return findings(admin, check="silent")[0]


def record(monkeypatch):
    monkeypatch.setattr(worker, "_last_security", None)
    worker.security_jobs()


def history(c, org_id, **q):
    r = c.get("/api/v1/security/history", params={"organization_id": org_id, **q})
    assert r.status_code == 200, r.text
    return r.json()


def test_an_accepted_risk_is_counted_apart_and_stays_listed(admin, synced, quiet):  # noqa: F811
    r = accept(admin, quiet, reason="  Spare laptop in a drawer ")
    assert r.status_code == 201, r.text
    t = overview(admin)["totals"]
    assert (t["silent"], t["accepted"], t["warranty"]) == (0, {"silent": 1}, 1)
    row = findings(admin, check="silent")[0]
    assert row["accepted"]["reason"] == "Spare laptop in a drawer"
    assert row["accepted"]["accepted_by"] and row["accepted"]["expires_on"] == iso(30)
    # the same device's other problem is untouched, and accepted rows come last
    assert [(x["check"], x["accepted"] is None) for x in findings(admin)] == [
        ("warranty", True),
        ("silent", False),
    ]
    run_sync(synced[1]["id"])
    assert overview(admin)["totals"]["accepted"] == {"silent": 1}


def test_withdrawing_counts_it_again_and_keeps_the_record(admin, quiet, owner):
    rid = accept(admin, quiet).json()["id"]
    assert admin.delete(f"{URL}/{rid}").status_code == 204
    t = overview(admin)["totals"]
    assert (t["silent"], t["accepted"]) == (1, {})
    assert admin.delete(f"{URL}/{rid}").status_code == 409
    assert admin.delete(f"{URL}/999").status_code == 404
    assert owner.execute(text("SELECT ended_by FROM risk_acceptances")).scalar_one()
    actions = [a["action"] for a in admin.get("/api/v1/audit").json()["items"]]
    assert "risk.accepted" in actions and "risk.withdrawn" in actions


def test_it_ends_after_its_last_day_and_can_be_accepted_again(admin, quiet, owner):
    accept(admin, quiet, expires=0)
    assert overview(admin)["totals"]["silent"] == 0
    owner.execute(text("UPDATE risk_acceptances SET expires_on = :d"), {"d": iso(-1)})
    assert overview(admin)["totals"]["silent"] == 1
    assert findings(admin, check="silent")[0]["accepted"] is None
    assert accept(admin, quiet, reason="Still in the drawer").status_code == 201
    assert overview(admin)["totals"]["silent"] == 0
    live, total = owner.execute(
        text("SELECT count(*) FILTER (WHERE ended_at IS NULL), count(*) FROM risk_acceptances")
    ).one()
    assert (live, total) == (1, 2)


def test_only_a_real_problem_with_a_reason_and_a_near_date_can_be_accepted(admin, quiet):
    assert accept(admin, quiet, expires=-1).status_code == 409
    assert accept(admin, quiet, expires=400).status_code == 409
    assert accept(admin, quiet, reason="   ").status_code == 422
    assert accept(admin, quiet, check="alerts").status_code == 422
    assert accept(admin, quiet, check="unmanaged").status_code == 409  # it has our agent
    assert accept(admin, {"asset_id": 999}).status_code == 404


def test_techs_see_accepted_risks_but_cannot_accept(admin, quiet, login):
    rid = accept(login("manager"), quiet).json()["id"]
    tech = login("tech")
    assert findings(tech, check="silent")[0]["accepted"]["id"] == rid
    assert accept(tech, quiet).status_code == 403
    assert tech.delete(f"{URL}/{rid}").status_code == 403


def test_the_worker_saves_one_row_per_client_and_day(
    admin,
    synced,  # noqa: F811
    quiet,
    make_org,
    owner,
    monkeypatch,
):
    org = synced[0]["id"]
    other = make_org("Beta LLC")["id"]
    record(monkeypatch)
    worker.security_jobs()  # within SECURITY_EVERY: skipped
    owner.execute(text("UPDATE security_snapshots SET day = day - 1"))
    accept(admin, quiet)
    record(monkeypatch)
    record(monkeypatch)
    days = history(admin, org)
    assert [(d["day"], d["silent"], d["accepted"]) for d in days] == [
        (iso(-1), 1, {}),
        (iso(0), 0, {"silent": 1}),
    ]
    assert [d["devices"] for d in history(admin, other)] == [0, 0]
    owner.execute(text("UPDATE security_snapshots SET day = day - 10"))
    assert history(admin, org, days=5) == []


def test_old_rmm_data_is_saved_as_not_measured(admin, synced, quiet, owner, monkeypatch):  # noqa: F811
    accept(admin, quiet)
    owner.execute(text("UPDATE asset_sources SET last_seen_at = last_seen_at - interval '3 days'"))
    record(monkeypatch)
    d = history(admin, synced[0]["id"])[0]
    assert (d["silent"], d["managed"], d["warranty"], d["accepted"]) == (None, None, 1, {})


def test_a_check_added_later_reads_as_not_measured(admin, synced, owner):  # noqa: F811
    owner.execute(
        text(
            "INSERT INTO security_snapshots (organization_id, day, counts) VALUES "
            """(:o, :d, '{"devices": 2, "warranty": 0, "warranty_unknown": 0, "accepted": {}}')"""
        ),
        {"o": synced[0]["id"], "d": biz_today() - timedelta(days=3)},
    )
    d = history(admin, synced[0]["id"])[0]
    assert (d["devices"], d["warranty"], d["os"]) == (2, 0, None)
    assert admin.get("/api/v1/security/history?organization_id=999").status_code == 404


def test_schema_guards(admin, synced, quiet, make_org, owner, monkeypatch):  # noqa: F811
    org, other = synced[0]["id"], make_org("Beta LLC")["id"]
    accept(admin, quiet)
    record(monkeypatch)
    for table in ("security_snapshots", "risk_acceptances"):
        forced = "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE relname = :t"
        assert owner.execute(text(forced), {"t": table}).scalar_one()
        can = "SELECT has_table_privilege('psa_app', :t, 'DELETE')"
        assert not owner.execute(text(can), {"t": table}).scalar_one()
        with new_session() as db:
            q = text(f"SELECT DISTINCT organization_id FROM {table}")
            assert db.execute(q).all() == []
            set_org_scope(db, str(org))
            assert db.execute(q).scalars().all() == [org]
            db.rollback()
    add = text(
        "INSERT INTO risk_acceptances (organization_id, asset_id, check_key, reason, expires_on,"
        " created_by) VALUES (:o, :a, :c, 'x', now(), :u)"
    )
    row = {"a": quiet["asset_id"], "u": admin.user["id"]}
    with pytest.raises(IntegrityError, match="fk_risk_acceptances_asset_org"):
        owner.execute(add, {**row, "o": other, "c": "os"})
    with pytest.raises(IntegrityError, match="uq_risk_acceptances_live"):
        owner.execute(add, {**row, "o": org, "c": "silent"})
