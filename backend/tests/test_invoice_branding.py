"""Invoice number format and the company logo."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import pytest
from PIL import Image

from app import invoice_numbers
from app.errors import Conflict
from tests.conftest import biz_today
from tests.test_payments import final_invoice

NUMBERING, LOGO = "/api/v1/settings/invoice-numbering", "/api/v1/settings/logo"
YEAR = biz_today().year


def picture(fmt="PNG", size=(300, 100), mode="RGB", color="red"):
    out = BytesIO()
    Image.new(mode, size, color).save(out, fmt)
    return out.getvalue()


def set_format(admin, fmt, **kw):
    return admin.put(NUMBERING, json={"format": fmt, **kw})


@pytest.fixture
def org(client_org):
    return client_org


# ---- numbering ----
@pytest.mark.parametrize(
    "fmt,number",
    [
        ("INV-{YYYY}-{NNNN}", "INV-2026-0042"),
        ("A{YY}{NNN}", "A26042"),
        ("ACME-{N}", "ACME-42"),
        ("{NNNNN}-X", "00042-X"),
    ],
)
def test_formats(fmt, number):
    assert invoice_numbers.render(invoice_numbers.validate(fmt), 2026, 42) == number


@pytest.mark.parametrize(
    "fmt",
    [
        "INV-{YYYY}",
        "{NNNN}",  # digits only: a check number could match it
        "{YYYY}-{NNNN}",
        "INV-{NNNN}-{NNNN}",
        "INV-{YYYY}{YY}-{NNNN}",
        "INV/{NNNN}",
        "INV {NNNN}",
        "INV-{MM}-{NNNN}",
        "CM-{YYYY}-{NNNN}",
        "INVOICENUMBER-{NNNN}",
    ],
)
def test_refused_formats(fmt):
    with pytest.raises(Conflict):
        invoice_numbers.validate(fmt)


def test_default_is_unchanged_and_a_new_format_only_affects_new_invoices(admin, biller, org):
    first = final_invoice(biller, org, 1000)
    assert first["number"] == f"INV-{YEAR}-0001"
    r = set_format(admin, "ACME-{YYYY}-{NNN}")
    assert r.json() == {
        "format": "ACME-{YYYY}-{NNN}",
        "next_number": 2,
        "example": f"ACME-{YEAR}-002",
    }
    assert final_invoice(biller, org, 1000)["number"] == f"ACME-{YEAR}-002"
    assert biller.get(f"/api/v1/invoices/{first['id']}").json()["number"] == first["number"]
    logged = admin.get("/api/v1/audit", params={"action": "settings.invoice_numbering"}).json()
    assert logged["items"][0]["before"]["format"] == "INV-{YYYY}-{NNNN}"


def test_next_number_only_goes_up(admin, biller, org):
    assert set_format(admin, "INV-{NNNN}", next_number=1500).json()["example"] == "INV-1500"
    assert final_invoice(biller, org, 1000)["number"] == "INV-1500"
    assert set_format(admin, "INV-{NNNN}", next_number=1501).status_code == 200
    refused = set_format(admin, "A-{NNNN}", next_number=1500)
    assert refused.status_code == 409
    assert admin.get(NUMBERING).json()["example"] == "INV-1501"  # the format was not saved either
    assert set_format(admin, "INV-{NNNN}", next_number=0).status_code == 422


def test_a_number_already_used_by_another_format_is_passed_over(admin, biller, org):
    set_format(admin, "A{YYYY}{NNNN}")
    assert final_invoice(biller, org, 1000)["number"] == f"A{YEAR}0001"
    set_format(admin, "A{NNNN}", next_number=int(f"{YEAR}0001"))
    assert final_invoice(biller, org, 1000)["number"] == f"A{YEAR}0002"


def test_invoices_finalized_at_the_same_moment_get_different_numbers(admin, biller, org):
    set_format(admin, "INV-{NNNN}")
    drafts = []
    for _ in range(6):
        body = {"organization_id": org, "include_unbilled": False}
        inv = biller.post("/api/v1/invoices", json=body).json()["id"]
        line = {"description": "Work", "quantity": "1", "unit_price_cents": 1000}
        biller.post(f"/api/v1/invoices/{inv}/lines", json=line)
        drafts.append(inv)
    with ThreadPoolExecutor(6) as pool:
        done = list(
            pool.map(lambda i: biller.post(f"/api/v1/invoices/{i}/finalize", json={}), drafts)
        )
    assert [r.status_code for r in done] == [200] * 6
    assert sorted(r.json()["number"] for r in done) == [f"INV-{n:04d}" for n in range(1, 7)]


def test_only_admins_change_numbering_and_logo(biller, admin):
    assert biller.get(NUMBERING).status_code == 403
    assert set_format(biller, "X-{NNNN}").status_code == 403
    assert biller.put(LOGO, content=picture()).status_code == 403
    assert biller.delete(LOGO).status_code == 403


# ---- logo ----
def pdf(client, invoice_id):
    r = client.get(f"/api/v1/invoices/{invoice_id}/pdf")
    assert r.status_code == 200
    return r.content


def has_picture(data):
    return b"/Subtype /Image" in data


def test_a_finalized_invoice_keeps_the_logo_it_was_issued_with(admin, biller, org):
    before = final_invoice(biller, org, 1000)
    assert admin.get(LOGO).status_code == 404
    r = admin.put(LOGO, content=picture())
    assert r.status_code == 200, r.text
    first_logo = r.json()["logo_id"]
    assert biller.get(LOGO).headers["content-type"] == "image/png"
    issued = final_invoice(biller, org, 1000)
    issued_pdf = pdf(biller, issued["id"])
    assert has_picture(issued_pdf) and b"Acme MSP LLC" in issued_pdf
    assert not has_picture(pdf(biller, before["id"]))

    assert admin.put(LOGO, content=picture("JPEG", color="blue")).json()["logo_id"] != first_logo
    assert admin.delete(LOGO).status_code == 204
    assert admin.get("/api/v1/settings").json()["logo_id"] is None
    assert has_picture(pdf(biller, issued["id"]))
    assert not has_picture(pdf(biller, final_invoice(biller, org, 1000)["id"]))


def test_credit_memos_show_the_logo(admin, biller, org):
    admin.put(LOGO, content=picture(mode="RGBA", color=(0, 0, 0, 0)))
    body = {
        "organization_id": org,
        "reason": "Billed in error",
        "lines": [{"description": "Credit", "quantity": 1, "unit_price_cents": 500}],
    }
    memo = biller.post("/api/v1/credit-memos", json=body)
    assert memo.status_code == 201, memo.text
    assert has_picture(biller.get(f"/api/v1/credit-memos/{memo.json()['id']}/pdf").content)


def test_logo_is_shrunk_and_bad_files_are_refused(admin, monkeypatch):
    assert admin.put(LOGO, content=picture(size=(4000, 1000))).status_code == 200
    assert Image.open(BytesIO(admin.get(LOGO).content)).size == (1200, 300)
    bad = (b"", b"<svg></svg>", picture("GIF"), picture()[:60], b"x" * (2 * 1024 * 1024 + 1))
    for data in bad:
        assert admin.put(LOGO, content=data).status_code == 409
    monkeypatch.setattr("app.logos.MAX_PIXELS", 100)
    assert "too large" in admin.put(LOGO, content=picture()).json()["detail"]
    assert Image.open(BytesIO(admin.get(LOGO).content)).size == (1200, 300)  # still the good one
