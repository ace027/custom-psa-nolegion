"""Quote pipeline report: outcomes, win rate and values by month sent."""

import pytest
from sqlalchemy import text

from tests.conftest import biz_today
from tests.test_quoting import draft, prospect, rates, tech  # noqa: F401 (fixtures)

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
