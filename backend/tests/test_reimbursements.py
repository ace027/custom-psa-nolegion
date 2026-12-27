"""Recording that expenses were paid back, so payroll cannot pay one twice."""

import csv
import io
from datetime import timedelta

import pytest
from sqlalchemy import text

from tests.conftest import biz_today
from tests.test_expenses import exp, monday, tech, travel  # noqa: F401  (fixtures)
from tests.test_timekeeping import audit_actions

URL = "/api/v1/reimbursements"


@pytest.fixture
def approved(admin, tech, travel):  # noqa: F811
    """Two reimbursable expenses and one that is not, in an approved week."""
    day = monday(1).isoformat()
    made = [
        exp(tech, category_id=travel, expense_date=day, **kw).json()["id"]
        for kw in (
            dict(description="Parking", amount_cents=1250, reimbursable=True),
            dict(description="Cable", amount_cents=2000, reimbursable=True),
            dict(description="Card", amount_cents=999, reimbursable=False),
        )
    ]
    assert tech.post("/api/v1/timesheet/submit", json={"week_start": day}).status_code == 200
    body = {"user_id": tech.user["id"], "week_start": day}
    assert admin.post("/api/v1/timesheet/approve", json=body).status_code == 200
    return made


def owed(c, **params):
    return c.get(URL, params=params).json()


def payroll(c, **params):
    span = {"from": monday(1).isoformat(), "to": biz_today().isoformat()}
    r = c.get("/api/v1/timesheets/expenses.csv", params={**span, **params})
    return list(csv.reader(io.StringIO(r.text)))


def test_marking_takes_it_off_the_owed_list_and_the_payroll_csv(admin, tech, approved, owner):  # noqa: F811
    parking, cable, _ = approved
    r = owed(admin)
    assert [x["id"] for x in r["items"]] == [parking, cable]
    assert (r["count"], r["total_cents"]) == (2, 3250)
    assert len(payroll(admin)) == 3

    done = admin.post(URL, json={"expense_ids": [parking], "reference": " Payroll 12 "})
    assert done.json() == {"count": 1, "total_cents": 1250}
    assert [x["id"] for x in owed(admin)["items"]] == [cable]
    assert [x[4] for x in payroll(admin)] == ["Description", "Cable"]

    [paid] = owed(admin, reimbursed=True)["items"]
    assert (paid["id"], paid["reimbursed_on"]) == (parking, biz_today().isoformat())
    assert paid["reimbursement_reference"] == "Payroll 12"
    full = payroll(admin, include_reimbursed=True)
    assert full[0][-1] == "Reimbursed on" and len(full) == 3
    assert {x[4]: x[7] for x in full[1:]} == {"Parking": biz_today().isoformat(), "Cable": ""}
    mine = {x["id"]: x["reimbursed_on"] for x in tech.get("/api/v1/expenses").json()}
    assert mine[parking] and mine[cable] is None
    assert "expense.reimburse" in audit_actions(owner)


def test_marking_is_all_or_nothing_and_never_twice(admin, tech, travel, approved):  # noqa: F811
    parking, cable, card = approved
    not_yet = exp(tech, category_id=travel, reimbursable=True).json()["id"]
    gone = exp(tech, category_id=travel, reimbursable=True).json()["id"]
    tech.post(f"/api/v1/expenses/{gone}/void")
    for bad, why in (
        (card, "not marked for reimbursement"),
        (not_yet, "not in an approved week"),
        (gone, "voided"),
    ):
        r = admin.post(URL, json={"expense_ids": [parking, bad]})
        assert r.status_code == 409 and why in r.json()["detail"]
    assert admin.post(URL, json={"expense_ids": [parking, 99999]}).status_code == 404
    assert admin.post(URL, json={"expense_ids": []}).status_code == 422
    tomorrow = (biz_today() + timedelta(days=1)).isoformat()
    future = {"expense_ids": [parking], "reimbursed_on": tomorrow}
    assert admin.post(URL, json=future).status_code == 409
    assert owed(admin)["count"] == 2  # nothing was recorded by any of those
    same_twice = admin.post(URL, json={"expense_ids": [parking, parking]})
    assert same_twice.json() == {"count": 1, "total_cents": 1250}
    again = admin.post(URL, json={"expense_ids": [cable, parking]})
    assert again.status_code == 409 and "already reimbursed" in again.json()["detail"]
    assert owed(admin)["count"] == 1


def test_a_reimbursed_expense_stays_locked_when_its_week_is_returned(admin, tech, approved):  # noqa: F811
    parking, cable, _ = approved
    admin.post(URL, json={"expense_ids": [parking]})
    week = {"user_id": tech.user["id"], "week_start": monday(1).isoformat()}
    r = admin.post("/api/v1/timesheet/return", json={**week, "reason": "Fix hours"})
    assert r.status_code == 200
    for c in (tech, admin):
        r = c.patch(f"/api/v1/expenses/{parking}", json={"amount_cents": 9999})
        assert r.status_code == 409 and "reimbursed" in r.json()["detail"]
        assert c.post(f"/api/v1/expenses/{parking}/void").status_code == 409
    assert tech.patch(f"/api/v1/expenses/{cable}", json={"amount_cents": 1}).status_code == 200
    assert owed(admin)["count"] == 0  # the other one waits for approval again
    assert owed(admin, reimbursed=True)["count"] == 1


def test_undo_makes_it_owed_again(admin, approved, owner):
    parking, cable, _ = approved
    admin.post(URL, json={"expense_ids": [parking, cable], "reference": "Check 7"})
    r = admin.post(f"{URL}/undo", json={"expense_ids": [parking]})
    assert r.json() == {"count": 1, "total_cents": 1250}
    [back] = owed(admin)["items"]
    assert back["id"] == parking and back["reimbursement_reference"] is None
    assert admin.post(f"{URL}/undo", json={"expense_ids": [parking]}).status_code == 409
    assert "expense.reimburse_undo" in audit_actions(owner)


def test_dates_filter_and_only_approvers_may(admin, tech, approved):  # noqa: F811
    day = monday(1)
    assert owed(admin, **{"from": day.isoformat(), "to": day.isoformat()})["count"] == 2
    assert owed(admin, **{"from": (day + timedelta(days=1)).isoformat()})["count"] == 0
    backwards = {"from": "2026-02-02", "to": "2026-01-01"}
    assert admin.get(URL, params=backwards).status_code == 409
    assert tech.get(URL).status_code == 403
    assert tech.post(URL, json={"expense_ids": approved[:1]}).status_code == 403


def test_database_refuses_a_half_recorded_reimbursement(owner, approved):
    parking, _, card = approved
    full = "reimbursed_on = now(), reimbursed_at = now(), reimbursed_by = 1"
    for sql, i in (
        ("UPDATE expenses SET reimbursed_on = now() WHERE id = :i", parking),
        (f"UPDATE expenses SET {full}, voided_at = now() WHERE id = :i", parking),
        (f"UPDATE expenses SET {full} WHERE id = :i", card),
    ):
        with pytest.raises(Exception, match="ck_expenses_reimbursed"):
            owner.execute(text(sql), {"i": i})
