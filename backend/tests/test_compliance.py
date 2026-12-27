"""The NIST SP 800-171 self-assessment: people answer, device checks only hint."""

import pytest
from sqlalchemy import text

from app.compliance_controls import CONTROLS, FAMILIES, HINTS
from app.security_report import LABELS
from tests.test_security_posture import synced  # noqa: F401
from tests.vendorfakes import vendors  # noqa: F401

URL = "/api/v1/security/assessment"


def get(c, org_id):
    r = c.get(URL, params={"organization_id": org_id})
    assert r.status_code == 200, r.text
    return r.json()


def put(c, org_id, control="3.5.3", status="met", code=200, **more):
    r = c.put(f"{URL}/{control}", json={"organization_id": org_id, "status": status, **more})
    assert r.status_code == code, r.text
    return r.json()


def one(body, control):
    return next(c for c in body["controls"] if c["control"] == control)


def test_the_list_has_every_requirement_of_revision_2():
    sizes = [len(texts) for texts in FAMILIES.values()]
    assert sizes == [22, 3, 9, 9, 11, 3, 6, 9, 2, 6, 3, 4, 16, 7] and sum(sizes) == 110
    assert len({text for _, text in CONTROLS.values()}) == 110
    assert "Multifactor" in CONTROLS["3.5.3"][1] and "FIPS" in CONTROLS["3.13.11"][1]
    assert set(HINTS) <= set(CONTROLS)
    assert {c for checks in HINTS.values() for c in checks} <= set(LABELS)


def test_nothing_is_assessed_until_a_person_answers(admin, synced):  # noqa: F811
    org = synced[0]["id"]
    body = get(admin, org)
    assert body["counts"]["not_assessed"] == body["total"] == 110
    assert all(c["status"] is None for c in body["controls"])
    put(admin, org, evidence="MFA policy, screenshot in Hudu", owner="Acme IT")
    body = get(admin, org)
    assert (body["counts"]["met"], body["counts"]["not_assessed"]) == (1, 109)
    row = one(body, "3.5.3")
    assert (row["status"], row["owner"]) == ("met", "Acme IT")
    assert row["answered_by"] and row["answered_at"]


def test_met_needs_evidence_and_not_applicable_needs_a_reason(admin, make_org):
    org = make_org()["id"]
    put(admin, org, code=409, evidence="   ")
    put(admin, org, status="not_applicable", code=409)
    put(admin, org, status="not_applicable", note="No wireless network")
    put(admin, org, status="certified", code=422)
    put(admin, org, control="3.99.1", evidence="x", code=404)
    put(admin, 999, evidence="x", code=404)


def test_device_checks_only_hint(admin, synced):  # noqa: F811
    org = synced[0]["id"]
    row = one(get(admin, org), "3.4.1")
    hints = {h["check"]: h for h in row["hints"]}
    assert hints["silent"]["problems"] == 1 and row["status"] is None
    # nothing was sent about encryption: not measured, never zero
    assert one(get(admin, org), "3.13.16")["hints"][0]["problems"] is None
    assert one(get(admin, org), "3.2.1")["hints"] == []


def test_without_devices_the_hints_are_not_measured(admin, make_org):
    row = one(get(admin, make_org()["id"]), "3.4.1")
    assert {h["problems"] for h in row["hints"]} == {None}


def test_an_answer_can_change_and_be_taken_back_and_the_log_keeps_both(admin, make_org, owner):
    org = make_org()["id"]
    put(admin, org, evidence="Policy")
    put(admin, org, status="not_met", note="Only for administrators")
    put(admin, org, status=None)
    put(admin, org, status=None)  # nothing to take back
    assert get(admin, org)["counts"]["not_assessed"] == 110
    log = owner.execute(
        text(
            "SELECT action, before->>'status', after->>'status' FROM audit_log "
            "WHERE action LIKE 'compliance.%' ORDER BY id"
        )
    ).all()
    assert [tuple(r) for r in log] == [
        ("compliance.answered", None, "met"),
        ("compliance.answered", "met", "not_met"),
        ("compliance.answer_removed", "not_met", None),
    ]


@pytest.mark.parametrize(("role", "code"), [("manager", 200), ("tech", 403), ("read_only", 403)])
def test_admins_and_managers_answer(make_org, login, admin, role, code):
    org = make_org()["id"]
    c = login(role)
    put(c, org, evidence="Policy", code=code)
    assert get(c, org)["total"] == 110


def test_answers_belong_to_one_client(admin, make_org):
    a, b = make_org("Acme")["id"], make_org("Globex")["id"]
    put(admin, a, evidence="Policy")
    assert get(admin, b)["counts"]["met"] == 0
