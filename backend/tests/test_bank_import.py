"""Recording payments from a bank CSV: reading, matching, and never recording a deposit twice."""

import pytest

from app.bank_import import _parse_cents
from tests.conftest import biz_today
from tests.test_payments import final_invoice, inv, pay

PREVIEW, IMPORT = "/api/v1/payments/bank-import/preview", "/api/v1/payments/bank-import"


@pytest.fixture
def org(org_ctx):
    return org_ctx["org"]  # "Acme Corp"


def csv_of(*rows, header="Date,Description,Amount"):
    return "\n".join([header, *rows])


def preview(client, text):
    r = client.post(PREVIEW, json={"csv_text": text})
    assert r.status_code == 200, r.text
    return r.json()


def row(d, org_id, apply_to="oldest", **kw):
    keep = ("amount_cents", "received_on", "method", "reference", "description", "same_recorded")
    return {
        **{k: d[k] for k in keep},
        "organization_id": org_id,
        "apply_to": apply_to,
        **kw,
    }


def record(client, *rows):
    return client.post(IMPORT, json={"rows": list(rows)})


# ---- reading ----
@pytest.mark.parametrize(
    "raw,cents",
    [
        ("$1,234.50", 123450),
        ("12", 1200),
        (".5", 50),
        ("(12.00)", -1200),
        ("12.00-", -1200),
        ("-3.10", -310),
        ("1.234", None),
        ("", None),
        ("abc", None),
        ("1.2.3", None),
    ],
)
def test_amounts_are_exact_cents(raw, cents):
    assert _parse_cents(raw) == cents


def test_reads_deposits_and_reports_what_it_could_not_read(biller, org):
    text = csv_of(
        "11/03/2026,Deposit,100.00",
        "11/04/2026,Rent,-900.00",
        "nonsense,Deposit,5.00",
        "11/05/2026,Deposit,lots",
        "12/31/2099,Deposit,5.00",
        "",
        '2026-11-06,"CHECK, mobile",20.00',
    )
    p = preview(biller, text)
    assert [
        (d["line"], d["received_on"], d["amount_cents"], d["method"]) for d in p["deposits"]
    ] == [
        (2, "2026-11-03", 10000, "ach"),
        (8, "2026-11-06", 2000, "check"),
    ]
    assert p["withdrawals"] == 1
    assert [s["line"] for s in p["skipped"]] == [4, 5, 6]


@pytest.mark.parametrize(
    "header,out,into",
    [
        ("Credit Debit Indicator", "Debit", "Credit"),
        ("Debit/Credit", "DR", "CR"),
        ("D/C", "D", "C"),
        ("Transaction Type", "Debit", "Credit"),
        ("Type", "ACH_DEBIT", "ACH_CREDIT"),
        ("Type", "ATM Withdrawal", "ACH"),
        ("Details", "DEBIT", "Debit card refund from Acme"),  # free text does not decide
    ],
)
def test_a_column_that_says_debit_makes_it_a_withdrawal(biller, org, header, out, into):
    text = csv_of(
        f"11/03/2026,250.00,{out},ACME CORP",
        f"11/04/2026,100.00,{into},ACME CORP",
        header=f"Posting Date,Transaction Amount,{header},Description",
    )
    p = preview(biller, text)
    assert ([d["amount_cents"] for d in p["deposits"]], p["withdrawals"]) == ([10000], 1)
    assert p["skipped"] == []


def test_the_direction_column_outranks_the_type_and_conflicts_are_listed(biller, org):
    text = csv_of(
        "11/03/2026,10.00,Credit,Debit card,Refund",
        "11/04/2026,20.00,Debit,ACH,Rent",
        "11/05/2026,30.00,,Debit card refund,Refund",
        header="Date,Amount,Credit Debit Indicator,Type,Description",
    )
    p = preview(biller, text)
    assert ([d["line"] for d in p["deposits"]], p["withdrawals"]) == ([2], 1)
    assert p["skipped"] == [{"line": 4, "reason": "The row says both debit and credit"}]


def test_an_odd_row_never_fails_the_file(biller, org):
    text = csv_of(
        "0001-01-01,No date,5.00",
        "11/03/2026,Over the limit,1000000000.01",
        f"11/03/2026,Digits,{'9' * 5000}",
        "11/03/2026,Rent,-1000000000.01",
        "11/04/2026,AC\x00ME\x07 CORP,100.00",
    )
    p = preview(biller, text)
    assert [s["line"] for s in p["skipped"]] == [2, 3, 4] and p["withdrawals"] == 1
    assert all(len(s["reason"]) < 100 for s in p["skipped"])
    [d] = p["deposits"]
    assert d["description"] == "ACME CORP"
    assert record(biller, row(d, org)).status_code == 201


def test_other_bank_layouts(biller, org):
    summary = "Summary,,,\nBeginning balance,,10.00,\n\n"
    p = preview(
        biller,
        summary
        + csv_of(
            "11/03/2026,Customer deposit,,75.25,1044",
            "11/04/2026,Power bill,80.00,,",
            header="Posted Date,Description,Debit,Credit,Check Number",
        ),
    )
    (d,) = p["deposits"]
    assert (d["amount_cents"], d["reference"], d["method"]) == (7525, "1044", "check")
    assert p["withdrawals"] == 1 and p["skipped"] == []
    r = biller.post(PREVIEW, json={"csv_text": "11/03/2026,100.00,Deposit"})
    assert r.status_code == 409 and "column headings" in r.json()["detail"]


# ---- matching ----
def test_suggestions(biller, make_org, org, company):
    globex = make_org("Globex")["id"]
    a, b = final_invoice(biller, org, 10000), final_invoice(biller, globex, 25000)
    c = final_invoice(biller, globex, 33300)
    p = preview(
        biller,
        csv_of(
            f"11/03/2026,ACH {a['number']} thanks,60.00",
            "11/03/2026,GLOBEX PAYMENTS,250.00",
            "11/03/2026,Mystery,333.00",
            "11/03/2026,ACME CORP,12.34",
            "11/03/2026,Unknown,1.00",
        ),
    )
    assert [(d["match"], d["organization_id"], d["invoice_id"]) for d in p["deposits"]] == [
        ("invoice_number", org, a["id"]),
        ("name_and_amount", globex, b["id"]),
        ("amount", globex, c["id"]),
        ("name", org, None),
        ("none", None, None),
    ]
    assert biller.get("/api/v1/payments").json()["total"] == 0  # a preview records nothing


def test_ambiguous_amounts_and_overlapping_names(biller, make_org, org, company):
    dental, other = make_org("Acme Corp Dental")["id"], make_org("Other")["id"]
    final_invoice(biller, other, 5000)
    mine = final_invoice(biller, dental, 5000)
    p = preview(
        biller,
        csv_of(
            "11/03/2026,Mystery,50.00",
            "11/03/2026,ACME CORP DENTAL LLC,50.00",
            "11/03/2026,ACME CORP DENTAL LLC,50.00",
        ),
    )
    assert [(d["match"], d["organization_id"], d["invoice_id"]) for d in p["deposits"]] == [
        ("none", None, None),
        ("name_and_amount", dental, mine["id"]),
        ("name", dental, None),  # the first deposit already pays that invoice
    ]


# ---- recording ----
def test_import_applies_to_the_invoice_oldest_first_or_credit(biller, org, company):
    a, b = final_invoice(biller, org, 10000), final_invoice(biller, org, 5000)
    text = csv_of("11/03/2026,one,40.00", "11/04/2026,two,100.00", "11/05/2026,three,30.00")
    d1, d2, d3 = preview(biller, text)["deposits"]
    r = record(
        biller,
        row(d1, org, "invoice", invoice_id=b["id"]),
        row(d2, org, "oldest"),
        row(d3, org, "credit"),
    )
    assert r.status_code == 201, r.text
    assert (r.json()["total_cents"], r.json()["applied_cents"]) == (17000, 14000)
    assert (inv(biller, a["id"])["balance_cents"], inv(biller, b["id"])["balance_cents"]) == (
        0,
        1000,
    )
    p = biller.get(f"/api/v1/payments/{r.json()['payment_ids'][2]}").json()
    assert (p["unapplied_cents"], p["received_on"], p["reference"]) == (3000, "2026-11-05", "three")
    assert p["notes"] == "Bank import: three"


def test_the_same_file_is_not_recorded_twice(biller, org, company):
    text = csv_of("11/03/2026,same,10.00", "11/03/2026,same,10.00")
    d1, d2 = preview(biller, text)["deposits"]
    assert not d1["already_recorded"] and not d2["already_recorded"]
    assert record(biller, row(d1, org)).status_code == 201
    # sending again what an old preview offered is refused and records nothing
    assert record(biller, row(d1, org)).status_code == 409
    assert biller.get("/api/v1/payments").json()["total"] == 1
    # both deposits are real: loading again offers only the second
    d1, d2 = preview(biller, text)["deposits"]
    assert (d1["already_recorded"], d2["already_recorded"]) == (True, False)
    first = record(biller, row(d2, org)).json()["payment_ids"][0]
    assert all(d["already_recorded"] for d in preview(biller, text)["deposits"])
    # voiding a payment frees its deposit to be recorded again
    biller.post(f"/api/v1/payments/{first}/void", json={"reason": "wrong client"})
    assert [d["already_recorded"] for d in preview(biller, text)["deposits"]] == [True, False]


def test_a_payment_typed_in_by_hand_is_pointed_out(biller, org, company):
    day = biz_today()
    pay(biller, org, 4200, received_on=day.isoformat(), reference="hand")
    d = preview(biller, csv_of(f"{day.isoformat()},Deposit,42.00"))["deposits"][0]
    assert not d["already_recorded"] and "Acme Corp" in d["similar_payment"]


def test_all_or_nothing(biller, make_org, org, company):
    other = make_org("Other")["id"]
    theirs, mine = final_invoice(biller, other, 5000), final_invoice(biller, org, 1000)
    d1, d2 = preview(biller, csv_of("11/03/2026,a,10.00", "11/04/2026,b,10.00"))["deposits"]
    for bad in (
        row(d2, org, "invoice", invoice_id=theirs["id"]),  # another client's invoice
        row(d2, org, "invoice", invoice_id=mine["id"]),  # d1 already pays all of it
        row(d2, 999999),
    ):
        r = record(biller, row(d1, org, "invoice", invoice_id=mine["id"]), bad)
        assert r.status_code in (404, 409), r.text
        assert biller.get("/api/v1/payments").json()["total"] == 0
    r = record(biller, row(d1, org, "invoice"))  # says an invoice, names none
    assert r.status_code == 422
