"""Quote pipeline report: outcomes, win rate and values by month sent."""

import pytest
from sqlalchemy import text

from tests.conftest import biz_today
from tests.test_quoting import (  # noqa: F401 (fixtures)
    client_agreement,
    draft,
    next_month_first,
    prospect,
    rates,
    surveyed,
    tech,
)

URL = "/api/v1/reports/quotes"


def sent(owner, tech, org, at, *, status="sent", days=None, valid_until="2999-01-01", cents=10000):  # noqa: F811
    """A quote put straight into the state under test; the real path cannot backdate a send."""
    owner.execute(
        text(
            "UPDATE quotes SET status = :s, sent_at = CAST(:at AS timestamptz), valid_until = :v, "
            "final_price_cents = :c, adjustment_reason = 'Arranged by the test', adjusted_by = created_by, "
            "decided_at = CAST(:at AS timestamptz) + make_interval(days => CAST(:d AS int)) "
            "WHERE id = :id"
        ),
        {
            "s": status,
            "at": at,
            "v": valid_until,
            "c": cents,
            "d": days,
            "id": draft(tech, org)["id"],
        },
    )


@pytest.fixture
def history(owner, tech, prospect, rates):  # noqa: F811
    a, b = "2026-03-10T17:00:00Z", "2026-04-10T17:00:00Z"
    sent(owner, tech, prospect, a, status="accepted", days=4, cents=50000)
    sent(owner, tech, prospect, a, status="declined", days=10)
    sent(owner, tech, prospect, a, valid_until="2026-04-01")  # no answer: expired
    sent(owner, tech, prospect, a, status="cancelled")  # revised or withdrawn
    sent(owner, tech, prospect, b, cents=70000)  # still open
    draft(tech, prospect)  # never sent


def test_outcomes_win_rate_and_values(biller, history):
    d = biller.get(URL, params={"from": "2026-03-01", "to": "2026-04-30"}).json()
    march, april = d["rows"]
    assert march == {
        "month": "2026-03",
        "sent": 4,
        "open": 0,
        "accepted": 1,
        "declined": 1,
        "expired": 1,
        "withdrawn": 1,
        "open_cents": 0,
        "accepted_cents": 50000,
        "win_bp": 3333,
        "median_days": 4,
    }
    assert (april["sent"], april["open"], april["open_cents"]) == (1, 1, 70000)
    assert (april["win_bp"], april["median_days"]) == (None, None)
    total = d["totals"]
    assert (total["month"], total["sent"], total["win_bp"]) == ("Total", 5, 3333)
    only_april = biller.get(URL, params={"from": "2026-04-01", "to": "2026-04-30"}).json()
    assert only_april["totals"]["sent"] == 1


def test_csv_matches_and_is_audited(admin, biller, history):
    r = biller.get(f"{URL}.csv", params={"from": "2026-03-01", "to": "2026-04-30"})
    header, march, *_, total = r.text.strip().split("\r\n")
    assert header.endswith("open_monthly_value,accepted_monthly_value,win_pct,median_days")
    assert march == "2026-03,4,0,1,1,1,1,0.00,500.00,33.33%,4"
    assert total.startswith("Total,5,1,1,1,1,1,700.00,500.00")
    log = admin.get("/api/v1/audit", params={"action": "report.export"}).json()
    assert log["items"][0]["detail"]["report"] == "quotes"


def test_a_real_sent_quote_shows_as_open(biller, tech, prospect, rates):  # noqa: F811
    q = draft(tech, prospect)
    assert tech.post(f"/api/v1/quotes/{q['id']}/submit").status_code == 200
    assert tech.post(f"/api/v1/quotes/{q['id']}/send", json={}).status_code == 200
    day = biz_today().isoformat()
    d = biller.get(URL, params={"from": day, "to": day}).json()
    assert (d["totals"]["open"], d["totals"]["open_cents"]) == (1, q["final_price_cents"])
    assert biller.get(URL, params={"from": day, "to": "2020-01-01"}).status_code == 409


def test_a_repriced_agreement_counts_only_the_change(
    admin,
    biller,
    tech,  # noqa: F811
    prospect,  # noqa: F811
    client_agreement,  # noqa: F811
):
    admin.patch("/api/v1/quotes/settings", json={"per_user_rate_cents": 5000})
    r = tech.post(
        f"/api/v1/surveys/{surveyed(tech, prospect)}/quote",
        json={
            "kind": "reprice",
            "agreement_id": client_agreement["id"],
            "effective_date": next_month_first().isoformat(),
        },
    )
    assert r.status_code == 201, r.text
    q = r.json()
    change = q["final_price_cents"] - client_agreement["unit_price_cents"]
    assert change < 0
    assert tech.post(f"/api/v1/quotes/{q['id']}/submit").status_code == 200
    assert tech.post(f"/api/v1/quotes/{q['id']}/send", json={}).status_code == 200
    day = biz_today().isoformat()
    span = {"from": day, "to": day}
    total = biller.get(URL, params=span).json()["totals"]
    assert (total["open_cents"], total["accepted_cents"]) == (change, 0)
    assert admin.post(f"/api/v1/quotes/{q['id']}/accept", json={}).status_code == 200
    total = biller.get(URL, params=span).json()["totals"]
    assert (total["open_cents"], total["accepted_cents"]) == (0, change)


def test_cancelling_an_expired_quote_keeps_it_in_the_win_rate(
    owner,
    biller,
    tech,  # noqa: F811
    prospect,  # noqa: F811
    rates,  # noqa: F811
):
    at = "2026-03-10T17:00:00Z"
    sent(owner, tech, prospect, at, status="accepted", days=1)
    sent(owner, tech, prospect, at, valid_until="2026-04-01")
    params = {"from": "2026-03-01", "to": "2026-03-31"}
    before = biller.get(URL, params=params).json()["totals"]
    lapsed = [q for q in tech.get("/api/v1/quotes").json() if q["status"] == "sent"]
    assert tech.post(f"/api/v1/quotes/{lapsed[0]['id']}/cancel", json={}).status_code == 200
    after = biller.get(URL, params=params).json()["totals"]
    assert (after["expired"], after["withdrawn"], after["win_bp"]) == (1, 0, 5000)
    assert after == before
