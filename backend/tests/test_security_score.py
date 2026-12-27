"""The security score: what counts, and when there is none."""

from sqlalchemy import text

from app import security_score as svc
from app import security_settings as settings
from tests.test_security_posture import add_hudu, findings, overview, set_os
from tests.test_security_records import accept, history, record
from tests.test_security_settings import fleet  # noqa: F401
from tests.vendorfakes import dev, vendors  # noqa: F401

FULL = dict.fromkeys(svc.WEIGHTS, settings.OK)
TOTAL = sum(svc.WEIGHTS.values())


def test_every_device_setting_is_scored():
    assert set(svc.WEIGHTS) == {"os", *settings.SETTINGS} - {"software"}


def test_the_score_is_the_weighted_share_that_passes():
    assert svc.score([FULL]) == {"score": 100, "coverage": 100}
    one_bad = {**FULL, "antivirus": settings.BAD}
    assert svc.score([one_bad])["score"] == (TOTAL - 5) * 100 // TOTAL
    # rounds down: one small problem in many devices is never 100
    assert svc.score([FULL] * 200 + [{**FULL, "tpm": settings.BAD}])["score"] == 99


def test_what_was_not_measured_lowers_the_coverage_and_never_the_score():
    unknown = {**FULL, "antivirus": settings.UNKNOWN}
    assert svc.score([unknown]) == {"score": 100, "coverage": (TOTAL - 5) * 100 // TOTAL}
    assert svc.score([FULL, {}]) == {"score": 100, "coverage": 50}
    assert svc.score([FULL, {}, {}]) == {"score": None, "coverage": 33}
    assert svc.score([]) == {"score": None, "coverage": None}


def test_the_page_scores_clients_and_devices_without_our_agent_cost_coverage(
    admin,
    fleet,  # noqa: F811
    vendors,  # noqa: F811
    owner,
):
    for name in ("PC-BAD", "PC-GOOD"):
        set_os(owner, name, "Windows 11 Pro 25H2 (build 26200)")
    o = overview(admin)
    t = o["totals"]
    # PC-BAD fails updates (5) and User Account Control (3); PC-OLD sent nothing
    assert t["score"] == (2 * TOTAL - 8) * 100 // (2 * TOTAL)
    assert t["coverage"] == 66
    assert o["score_weights"] == svc.WEIGHTS and o["clients"][0]["score"] == t["score"]
    add_hudu(
        admin,
        vendors,
        fleet[0],
        [
            dev("h1", "SWITCH", "SER-HUDU-001", kind="network"),  # not expected to run our agent
            dev("h2", "SRV-1", "SER-HUDU-002", kind="server"),
            dev("h3", "SRV-2", "SER-HUDU-003", kind="server"),
        ],
    )
    t = overview(admin)["totals"]
    assert (t["score"], t["coverage"]) == (None, 40)


def test_accepting_a_risk_does_not_raise_the_score(admin, fleet, owner, monkeypatch):  # noqa: F811
    owner.execute(text("UPDATE assets SET retired_at = now() WHERE name = 'PC-OLD'"))
    before = overview(admin)["totals"]["score"]
    accept(admin, findings(admin, check="uac")[0], check="uac")
    t = overview(admin)["totals"]
    assert (t["uac"], t["score"]) == (0, before) and before < 100
    record(monkeypatch)
    assert history(admin, fleet[0]["id"])[0]["score"] == before
    admin.patch(f"/api/v1/integrations/{fleet[1]['id']}", json={"enabled": False})
    t = overview(admin)["totals"]
    assert (t["score"], t["coverage"]) == (None, None)
