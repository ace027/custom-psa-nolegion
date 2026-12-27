"""A client can have a separate sales tax rate for products (docs/BILLING.md)."""

from types import SimpleNamespace as N

import pytest

from app.invoice_pdf import tax_by_rate
from tests.conftest import biz_today


@pytest.fixture
def org(biller, org_ctx, company):
    r = set_rates(biller, org_ctx["org"], tax_rate_bp=825, product_tax_rate_bp=600)
    assert r.status_code == 200 and r.json()["product_tax_rate_bp"] == 600
    return org_ctx["org"]


def set_rates(client, org, **rates):
    return client.patch(f"/api/v1/organizations/{org}/billing", json=rates)


def draft(client, org, **kw):
    r = client.post("/api/v1/invoices", json={"organization_id": org, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def add(client, inv, **kw):
    body = {"description": "Item", "unit_price_cents": 10000, "taxable": True, **kw}
    r = client.post(f"/api/v1/invoices/{inv['id']}/lines", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_products_use_their_rate_and_labor_keeps_the_other(
    biller, org, make_ticket, log, wt, admin
):
    log(make_ticket()["id"], wt["Onsite"], 60)  # taxable labor, $200.00
    p = admin.post("/api/v1/products", json={"name": "Switch", "unit_price_cents": 9999}).json()
    for taxable in (True, False):
        r = biller.post(
            "/api/v1/product-charges",
            json={
                "organization_id": org,
                "product_id": p["id"],
                "description": f"Switch {taxable}",
                "quantity": "1",
                "unit_price_cents": 9999,
                "taxable": taxable,
                "charged_on": biz_today().isoformat(),
            },
        )
        assert r.status_code == 201, r.text
    inv = draft(biller, org)
    got = {(ln["kind"], ln["tax_rate_bp"], ln["tax_cents"]) for ln in inv["lines"]}
    assert got == {("time", 825, 1650), ("product", 600, 600), ("product", 0, 0)}
    assert inv["tax_cents"] == 2250
    pdf = biller.get(f"/api/v1/invoices/{inv['id']}/pdf").content
    assert b"Total tax" in pdf and b"Tax at 6%" in pdf and b"Tax at 8.25%" in pdf


def test_no_product_rate_means_one_rate_for_everything(biller, org):
    assert set_rates(biller, org, product_tax_rate_bp=None).json()["product_tax_rate_bp"] is None
    inv = draft(biller, org, include_unbilled=False)
    assert add(biller, inv, tax_as="products")["tax_rate_bp"] == 825
    # leaving the field out of a change keeps it; zero is a real rate
    set_rates(biller, org, product_tax_rate_bp=0)
    assert set_rates(biller, org, tax_rate_bp=900).json()["product_tax_rate_bp"] == 0
    assert add(biller, inv, tax_as="products")["tax_cents"] == 0
    assert set_rates(biller, org, product_tax_rate_bp=10001).status_code == 422


def test_editing_a_line_keeps_or_changes_its_rate(biller, org):
    inv = draft(biller, org, include_unbilled=False)
    line = add(biller, inv, tax_as="products")
    assert (line["tax_rate_bp"], line["tax_cents"]) == (600, 600)
    url = f"/api/v1/invoice-lines/{line['id']}"
    for body, rate in (
        ({"unit_price_cents": 20000}, 600),
        ({"taxable": True}, 600),
        ({"taxable": True, "tax_as": "services"}, 825),
        ({"taxable": False}, 0),
        ({"taxable": True, "tax_as": "products"}, 600),
    ):
        got = biller.patch(url, json=body).json()
        assert got["tax_rate_bp"] == rate and got["tax_cents"] == 20000 * rate // 10000
    assert biller.patch(url, json={"tax_as": "other"}).status_code == 422


def test_credit_memo_lines_choose_the_rate_they_reverse(biller, org):
    item = {"description": "x", "unit_price_cents": 10000, "taxable": True}
    r = biller.post(
        "/api/v1/credit-memos",
        json={
            "organization_id": org,
            "reason": "Billed in error",
            "lines": [{**item, "tax_as": "products"}, item],
        },
    )
    assert r.status_code == 201, r.text
    assert r.json()["tax_cents"] == 600 + 825
    pdf = biller.get(f"/api/v1/credit-memos/{r.json()['id']}/pdf").content
    assert b"Tax at 6%" in pdf


def test_the_split_shows_only_when_rates_are_mixed():
    a, b, c = (N(tax_rate_bp=r, tax_cents=t) for r, t in ((825, 10), (825, 5), (0, 0)))
    assert tax_by_rate([a, b, c]) == []
    assert tax_by_rate([a, b, c, N(tax_rate_bp=600, tax_cents=7)]) == [
        ["Tax at 6%", "$0.07"],
        ["Tax at 8.25%", "$0.15"],
    ]
