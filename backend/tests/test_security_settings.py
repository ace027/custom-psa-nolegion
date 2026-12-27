"""Security settings read by the agent: how each is judged, and what counts as not measured."""

from datetime import UTC, datetime, timedelta
from typing import get_args

import pytest
from sqlalchemy import update

from app import db as dbmod
from app import security_posture as posture
from app import security_schemas as schemas
from app import security_settings as svc
from app import software_rules
from app.models import KnownWeakness
from tests.test_asset_sync import setup_rmm
from tests.test_security_posture import findings, overview
from tests.test_security_records import accept, history, record
from tests.vendorfakes import dev, run_sync, vendors  # noqa: F401

NOW = datetime.now(UTC)
ACCOUNT = {"sid": "S-1-5-21-1", "name": "PC\\ann", "kind": "user", "disabled": False}
DEFENDER = {"name": "Defender", "enabled": True, "up_to_date": True, "definitions_age_days": None}
GOOD = {
    "encryption": {"protected": True, "state": "encrypted"},
    "tpm": {"present": True, "version": "2.0"},
    "secure_boot": True,
    "antivirus": {"source": "security_center", "products": [DEFENDER]},
    "firewall": {"domain": True, "private": True, "public": True, "other_products": []},
    "administrators": {"members": [ACCOUNT], "truncated": False},
    "remote_desktop": {"enabled": False, "nla_required": None},
    "smb1": False,
    "uac": True,
}


def at(days=0):
    return (NOW - timedelta(days=days)).isoformat()


def sent(age=0, errors=None, **over):
    checks = {k: {"value": v, "error": None} for k, v in {**GOOD, **over}.items()}
    checks |= {k: {"value": None, "error": e} for k, e in (errors or {}).items()}
    return {"checked_at": at(age), "checks": checks}


def scan(missing=0, age=0, oldest=None, restart=False):
    return {
        "scanned_at": at(age),
        "missing_security": missing,
        "oldest_security_released_at": oldest,
        "restart_required": restart,
    }


ZIP = {"cve": "CVE-2026-0001", "program": "Zip 2", "version": "2.3", "fixed": "2.4"}


def programs(age=0, **over):
    """What the sync keeps about a device's programs; by default a full list without a match."""
    base = {"error": None, "incomplete": False, "rules": "v1", "affected": [], "unclear": []}
    return {"checked_at": at(age), **base, **over}


@pytest.fixture(autouse=True)
def rules_v1(monkeypatch):
    monkeypatch.setattr(software_rules, "version", lambda: "v1")


def judge(check, value):
    return svc.judge({"os_family": "windows", "security": sent(**{check: value})}, NOW)[check]


def test_the_api_lists_every_setting():
    assert set(get_args(schemas.SettingCheck)) == set(svc.SETTINGS)
    assert set(svc.SETTINGS) <= set(schemas.PostureCounts.model_fields)
    assert set(posture.COUNT_KEYS) == set(schemas.PostureCounts.model_fields)


def test_a_well_set_up_device_has_no_problem():
    data = {"os_family": "windows", "security": sent(), "patches": scan(), "software": programs()}
    assert set(svc.judge(data, NOW).values()) == {("ok", None)}


FW = GOOD["firewall"]
SILENT = {**DEFENDER, "up_to_date": None}
FIVE = [{**ACCOUNT, "name": f"PC\\u{i}"} for i in range(5)]


@pytest.mark.parametrize(
    ("check", "value", "status", "text"),
    [
        ("encryption", {"protected": False, "state": "decrypted"}, "bad", "not encrypted"),
        ("encryption", {"protected": False, "state": "encrypted"}, "bad", "suspended"),
        ("encryption", {"protected": False, "state": None}, "bad", "does not protect"),
        ("tpm", {"present": False, "version": None}, "bad", "no usable TPM"),
        ("secure_boot", False, "bad", "Secure Boot"),
        ("uac", False, "bad", "User Account Control"),
        ("smb1", True, "bad", "SMB 1"),
        ("antivirus", {"source": "security_center", "products": []}, "bad", "No antivirus"),
        # a server only shows Defender, so another product may be protecting it
        ("antivirus", {"source": "defender", "products": []}, "unknown", "Windows Server"),
        (
            "antivirus",
            {"source": "defender", "products": [{**DEFENDER, "definitions_age_days": 30}]},
            "bad",
            "old definitions",
        ),
        # on, but nothing says how old the definitions are, or that they ever arrived
        ("antivirus", {"source": "defender", "products": [SILENT]}, "unknown", "how old"),
        ("antivirus", {"source": "security_center", "products": [SILENT]}, "unknown", "how old"),
        ("antivirus", {"source": "security_center", "products": [SILENT, DEFENDER]}, "ok", None),
        (
            "antivirus",
            {"source": "defender", "products": [{**SILENT, "definitions_age_days": 0}]},
            "ok",
            None,
        ),
        ("firewall", {**FW, "public": False}, "bad", "off for public networks"),
        ("firewall", {**FW, "public": False, "other_products": None}, "bad", "not be seen"),
        ("firewall", {**FW, "public": False, "other_products": [DEFENDER]}, "ok", None),
        ("administrators", {"members": FIVE, "truncated": False}, "bad", "5 administrators"),
        (
            "administrators",
            {"members": [*FIVE[:3], {**FIVE[3], "disabled": True}], "truncated": False},
            "ok",
            None,
        ),
        ("remote_desktop", {"enabled": True, "nla_required": True}, "ok", None),
        ("remote_desktop", {"enabled": True, "nla_required": False}, "bad", "NLA"),
        ("remote_desktop", {"enabled": True, "nla_required": None}, "unknown", "did not say"),
        # a shape this version does not know
        ("uac", "on", "unknown", "could not be understood"),
        ("encryption", {}, "unknown", "could not be understood"),
        # a null inside an answer is neither a pass nor a problem
        ("encryption", {"protected": None, "state": None}, "unknown", "understood"),
        ("tpm", {"present": None, "version": None}, "unknown", "understood"),
        ("firewall", {**FW, "domain": None}, "unknown", "understood"),
        ("remote_desktop", {"enabled": None, "nla_required": None}, "unknown", "understood"),
        ("administrators", {"members": [], "truncated": None}, "unknown", "understood"),
        (
            "antivirus",
            {"source": "defender", "products": [{**DEFENDER, "enabled": None}]},
            "unknown",
            "understood",
        ),
    ],
)
def test_how_a_setting_is_judged(check, value, status, text):
    got = judge(check, value)
    assert got[0] == status
    assert got[1] is None if text is None else text in got[1]


def test_what_was_not_read_is_unknown_with_the_reason():
    windows = {"os_family": "windows"}
    data = {**windows, "security": sent(errors={"encryption": "ask WMI: (0x80041013)"})}
    assert svc.judge(data, NOW)["encryption"] == (
        "unknown",
        "Could not be read: ask WMI: (0x80041013)",
    )
    never = svc.judge({**windows, "security": None, "patches": None}, NOW)
    assert never["uac"] == ("unknown", svc.NOT_SENT)
    assert never["updates"] == ("unknown", svc.NOT_SCANNED)
    old = svc.judge({**windows, "security": sent(20, uac=False), "patches": scan(3, 20)}, NOW)
    assert {s for s, _ in old.values()} == {"unknown"} and "too long ago" in old["uac"][1]
    assert set(svc.judge({"os_family": "linux"}, NOW).values()) == {("unknown", svc.NOT_WINDOWS)}


def test_missing_updates():
    def updates(**kw):
        return svc.judge({"os_family": "windows", "patches": scan(**kw)}, NOW)["updates"]

    assert updates() == ("ok", None)
    assert updates(missing=1) == ("bad", "1 security update missing")
    assert updates(missing=2, oldest="2026-11-10T18:00:00Z", restart=True) == (
        "bad",
        "2 security updates missing, the oldest released 10 Nov 2026. Waiting for a restart",
    )


def software(value):
    return svc.judge({"os_family": "windows", "software": value}, NOW)["software"]


@pytest.mark.parametrize(
    ("value", "status", "text"),
    [
        (programs(), "ok", None),
        (programs(affected=[ZIP]), "bad", "Zip 2, version 2.3: CVE-2026-0001, fixed in 2.4"),
        # a match counts even when the rest of the answer is weak
        (programs(affected=[ZIP], unclear=[ZIP], incomplete=True, rules="v0"), "bad", "Zip 2"),
        (programs(affected=[ZIP] * 7), "bad", " and 2 more"),
        (programs(unclear=[{**ZIP, "version": None}]), "unknown", "May have a known weakness: Zip"),
        (programs(rules="v0"), "unknown", "The rules changed"),
        (programs(rules=None), "unknown", "The rules changed"),
        (programs(incomplete=True), "unknown", "incomplete"),
        (programs(incomplete=None), "unknown", "understood"),
        (programs(error="no access"), "unknown", "Could not be read: no access"),
        (programs(error=""), "unknown", "no reason given"),
        (programs(age=20, affected=[ZIP]), "unknown", "too long ago"),
        ({"checked_at": at()}, "unknown", "understood"),
        (None, "unknown", svc.NOT_SENT),
    ],
)
def test_no_known_weakness_needs_a_full_list_and_the_rules_in_use(value, status, text):
    got = software(value)
    assert got[0] == status
    assert got[1] is None if text is None else text in got[1]


def test_without_rules_no_program_was_checked(monkeypatch):
    monkeypatch.setattr(software_rules, "version", lambda: None)
    assert software(programs(rules=None)) == ("unknown", svc.NO_RULES)


def device(ext, name, **extra):
    d = dev(ext, name, f"SER-{name}", last_seen=NOW)
    d.extra = {"os_family": "windows", "agent_status": "active", "status": "active", **extra}
    return d


@pytest.fixture
def fleet(admin, make_org, vendors):  # noqa: F811
    org, i, v = setup_rmm(
        admin,
        make_org,
        vendors,
        [
            device("1", "PC-BAD", security=sent(uac=False), patches=scan(2), software=programs()),
            device("2", "PC-GOOD", security=sent(), patches=scan(), software=programs()),
            device("3", "PC-OLD", security=None, patches=None, software=None),
        ],
    )
    run_sync(i["id"])
    return org, i, v


def unmeasured(c, check, **q):
    r = c.get("/api/v1/security/unmeasured", params={"check": check, **q})
    assert r.status_code == 200, r.text
    return [(x["asset_name"], x["reason"]) for x in r.json()]


def test_the_page_counts_problems_and_devices_that_were_not_measured(admin, fleet):
    t = overview(admin)["totals"]
    assert (t["uac"], t["updates"], t["encryption"]) == (1, 1, 0)
    assert t["settings_unknown"] == dict.fromkeys(svc.SETTINGS, 1)
    row = findings(admin, check="uac")[0]
    assert (row["asset_name"], row["message"]) == ("PC-BAD", "User Account Control is off")
    assert unmeasured(admin, "uac", organization_id=fleet[0]["id"]) == [("PC-OLD", svc.NOT_SENT)]
    assert admin.get("/api/v1/security/unmeasured?check=silent").status_code == 409
    assert admin.get("/api/v1/security/unmeasured?check=uac&organization_id=999").status_code == 404


def test_an_rmm_that_sends_no_settings_reads_as_not_measured(admin, fleet):
    _, i, v = fleet
    v.assets["7"] = [device("1", "PC-BAD", security=None, patches=None)]
    run_sync(i["id"])
    t = overview(admin)["totals"]
    # the two devices the RMM no longer lists keep their last answer until they are retired
    assert (t["uac"], t["settings_unknown"]["uac"]) == (0, 2)
    v.assets["7"] = [device(n, f"PC-{x}") for n, x in (("1", "BAD"), ("2", "GOOD"), ("3", "OLD"))]
    for d in v.assets["7"]:
        d.extra |= {"security": None, "patches": None, "software": None}
    run_sync(i["id"])
    t = overview(admin)["totals"]
    assert {t[k] for k in svc.SETTINGS} == {None}


def test_a_failed_call_keeps_the_last_answer(admin, fleet):
    _, i, v = fleet
    v.assets["7"] = [device("1", "PC-BAD"), device("2", "PC-GOOD"), device("3", "PC-OLD")]
    run_sync(i["id"])
    t = overview(admin)["totals"]
    assert (t["uac"], t["updates"], t["settings_unknown"]["uac"]) == (1, 1, 1)


def test_a_setting_can_be_accepted_and_is_kept_in_the_history(admin, fleet, monkeypatch):
    assert accept(admin, findings(admin, check="uac")[0], check="uac").status_code == 201
    t = overview(admin)["totals"]
    assert (t["uac"], t["accepted"]) == (0, {"uac": 1})
    record(monkeypatch)
    day = history(admin, fleet[0]["id"])[0]
    assert (day["uac"], day["updates"], day["settings_unknown"]["uac"]) == (0, 1, 1)


def test_without_an_rmm_no_setting_is_measured(admin, fleet):
    admin.patch(f"/api/v1/integrations/{fleet[1]['id']}", json={"enabled": False})
    t = overview(admin)["totals"]
    assert {t[k] for k in (*svc.SETTINGS, "settings_unknown")} == {None}
    assert findings(admin) == [] and unmeasured(admin, "uac") == []


def test_a_weak_program_is_listed_and_cannot_be_accepted(admin, fleet):
    _, i, v = fleet
    v.assets["7"][1] = device("2", "PC-GOOD", software=programs(affected=[ZIP]))
    run_sync(i["id"])
    assert overview(admin)["totals"]["software"] == 1
    row = findings(admin, check="software")[0]
    assert (row["asset_name"], row["message"][:5]) == ("PC-GOOD", "Zip 2")
    assert accept(admin, row, check="software").status_code == 422


def test_the_page_says_how_much_of_the_public_list_was_looked_at(admin, monkeypatch):
    got = overview(admin)["software_rules"]
    assert (got["listed"], got["list_copied_at"]) == (0, None)
    row = {"vendor": "V", "product": "P", "name": "N", "description": "D", "ransomware": False}
    cves = [f"CVE-2026-000{n}" for n in (1, 2, 3)]
    with dbmod.new_session() as db:
        for cve in cves:
            db.add(KnownWeakness(cve_id=cve, added_on=NOW.date(), fetched_at=NOW, **row))
        db.commit()
    monkeypatch.setattr(software_rules, "active", lambda: ([], frozenset({cves[0], "CVE-1999-1"})))
    got = overview(admin)["software_rules"]
    assert (got["rules"], got["listed"], got["not_looked_at"]) == (0, 3, 2)
    assert datetime.fromisoformat(got["list_copied_at"]) == NOW
    assert got["list_stale"] is False
    monkeypatch.setattr(software_rules, "not_programs", lambda: ({("V", "Other")}, set()))
    assert overview(admin)["software_rules"]["not_looked_at"] == 2
    monkeypatch.setattr(software_rules, "not_programs", lambda: ({("V", "P")}, set()))
    assert overview(admin)["software_rules"]["not_looked_at"] == 0
    monkeypatch.setattr(software_rules, "not_programs", lambda: ({("V", "P")}, {cves[1]}))
    assert overview(admin)["software_rules"]["not_looked_at"] == 1
    with dbmod.new_session() as db:
        db.execute(update(KnownWeakness).values(fetched_at=NOW - timedelta(days=4)))
        db.commit()
    assert overview(admin)["software_rules"]["list_stale"] is True
