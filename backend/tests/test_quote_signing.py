"""A client contact reads, signs or declines a proposal in the portal."""

import hashlib
import json
from datetime import timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.db import new_session, set_org_scope
from app.quote_pdf import undrawable
from tests.conftest import biz_today
from tests.test_portal import add_contact, anon_client, link_emails, portal_on, sign_in, token_for  # noqa: F401
from tests.test_quoting import approved, client_agreement, prospect, rates, tech  # noqa: F401

P = "/api/v1/portal/quotes"


@pytest.fixture
def signer(admin, prospect, sign_in):  # noqa: F811
    c = add_contact(admin, prospect, "Sam Signer", "sam@newco.com")
    r = admin.patch(f"/api/v1/contacts/{c['id']}", json={"portal_quotes": True})
    assert r.status_code == 200 and r.json()["portal_quotes"] is True
    return sign_in("sam@newco.com")


@pytest.fixture
def sent(tech, prospect, rates):  # noqa: F811
    q = approved(tech, prospect)
    r = tech.post(f"/api/v1/quotes/{q['id']}/send", json={})
    assert r.status_code == 200, r.text
    return r.json()


def body(client, qid, **kw):
    terms = client.get(f"{P}/{qid}").json()["terms_sha256"]
    return {"name": "Sam Signer", "title": "Owner", "agree": True, "terms_sha256": terms, **kw}


def staff_mail(owner_engine):
    with owner_engine.connect() as c:
        return c.execute(
            text(
                "SELECT to_emails->>0, subject, body_text FROM email_messages WHERE subject LIKE :s"
            ),
            {"s": "PSA: quote%"},
        ).all()


def expire(owner_engine, qid):
    with owner_engine.begin() as c:
        c.execute(text("ALTER TABLE quotes DISABLE TRIGGER quotes_guard"))
        c.execute(
            text("UPDATE quotes SET valid_until = :d WHERE id = :i"),
            {"d": biz_today() - timedelta(days=1), "i": qid},
        )
        c.execute(text("ALTER TABLE quotes ENABLE TRIGGER quotes_guard"))


def test_signing_keeps_the_evidence_and_waits_for_staff(
    signer,
    sent,
    admin,
    tech,
    owner_engine,  # noqa: F811
):
    [row] = signer.get(P).json()
    assert row["status"] == "open" and row["price_cents"] == 157500
    d = signer.get(f"{P}/{sent['id']}").json()
    assert d["base_cents"] == 126000 and "authorized to sign" in d["consent_text"]
    r = signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"], name=" Sam\u0000 S. "))
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "signed" and r.json()["signed_by"] == "Sam S."
    # nothing starts by itself
    q = admin.get(f"/api/v1/quotes/{sent['id']}").json()
    assert q["status"] == "sent" and q["resulting_agreement_id"] is None
    assert q["signature"]["signer_email"] == "sam@newco.com" and "document" not in q["signature"]
    org = admin.get(f"/api/v1/organizations/{q['organization_id']}").json()
    assert org["status"] == "prospect"
    # both sides download the same frozen copy
    mine, theirs = signer.get(f"{P}/{q['id']}/pdf"), admin.get(f"/api/v1/quotes/{q['id']}/pdf")
    assert mine.content == theirs.content and b"Signed electronically" in mine.content
    assert "-signed.pdf" in theirs.headers["content-disposition"]
    [(to, subject, text_)] = staff_mail(owner_engine)
    assert to == tech.user["email"] and subject.endswith("was signed") and "Sam S." in text_
    # twice is refused, and so is declining afterwards
    again = signer.post(f"{P}/{q['id']}/sign", json=body(signer, q["id"]))
    assert again.status_code == 409 and "already signed" in again.json()["detail"]
    assert signer.post(f"{P}/{q['id']}/decline", json={}).status_code == 409
    log = admin.get("/api/v1/audit", params={"action": "portal.quote_sign"}).json()["items"]
    assert log[0]["after"]["signer_name"] == "Sam S." and "document" not in log[0]["after"]


def test_staff_can_accept_a_signed_quote_even_after_it_would_have_expired(
    signer, sent, admin, owner_engine
):
    assert signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"])).status_code == 201
    expire(owner_engine, sent["id"])
    assert admin.get(f"/api/v1/quotes/{sent['id']}").json()["is_expired"] is False
    r = admin.post(f"/api/v1/quotes/{sent['id']}/accept", json={})
    assert r.status_code == 200 and r.json()["resulting_agreement_id"]
    assert signer.get(f"{P}/{sent['id']}").json()["status"] == "accepted"
    assert b"Signed electronically" in signer.get(f"{P}/{sent['id']}/pdf").content


def test_revising_a_signed_quote_needs_a_new_signature(signer, sent, tech, admin):
    assert signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"])).status_code == 201
    signed_pdf = signer.get(f"{P}/{sent['id']}/pdf").content
    assert admin.patch(f"/api/v1/quotes/{sent['id']}", json={"notes": "x"}).status_code == 409
    new = tech.post(f"/api/v1/quotes/{sent['id']}/revise").json()
    assert new["version"] == sent["version"] + 1 and new["signature"] is None
    # the old one can't start an agreement, but the client keeps what they signed
    assert admin.post(f"/api/v1/quotes/{sent['id']}/accept", json={}).status_code == 409
    [row] = signer.get(P).json()
    assert (row["id"], row["status"]) == (sent["id"], "withdrawn")
    assert signer.get(f"{P}/{sent['id']}/pdf").content == signed_pdf
    again = signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"]))
    assert again.status_code == 409


def test_an_expired_quote_cannot_be_signed(signer, sent, owner_engine):
    data = body(signer, sent["id"])
    expire(owner_engine, sent["id"])
    assert signer.get(P).json()[0]["status"] == "expired"
    r = signer.post(f"{P}/{sent['id']}/sign", json=data)
    assert r.status_code == 409 and "expired" in r.json()["detail"]


def test_signing_needs_agreement_a_name_and_the_terms_on_screen(signer, sent, admin):
    data = body(signer, sent["id"])
    url = f"{P}/{sent['id']}/sign"
    assert signer.post(url, json={**data, "agree": False}).status_code == 422
    assert signer.post(url, json={**data, "name": " "}).status_code == 422
    admin.patch("/api/v1/settings", json={"company_name": "Another Name LLC"})
    r = signer.post(url, json=data)
    assert r.status_code == 409 and "changed" in r.json()["detail"]
    assert signer.post(url, json=body(signer, sent["id"])).status_code == 201


def test_declining_closes_the_quote_and_tells_staff(signer, sent, admin, owner_engine):
    r = signer.post(f"{P}/{sent['id']}/decline", json={"note": "Too much"})
    assert r.status_code == 200 and r.json()["status"] == "declined"
    assert "decision_note" not in r.json()
    q = admin.get(f"/api/v1/quotes/{sent['id']}").json()
    assert q["status"] == "declined"
    assert q["decision_note"] == "Declined in the portal by Sam Signer: Too much"
    assert staff_mail(owner_engine)[0][1].endswith("was declined")


def test_only_allowed_contacts_see_proposals_and_only_an_admin_allows_them(
    admin,
    tech,
    prospect,
    sent,
    sign_in,
    anon,  # noqa: F811
):
    c = add_contact(admin, prospect, "Bill Payer", "bill@newco.com", billing=True)
    r = tech.patch(f"/api/v1/contacts/{c['id']}", json={"portal_quotes": True})
    assert r.status_code == 403
    bill = sign_in("bill@newco.com")
    assert bill.get("/api/v1/portal/me").json()["can_sign_quotes"] is False
    one = f"{P}/{sent['id']}"
    data = {"name": "Bill", "agree": True, "terms_sha256": "0" * 64}
    for who, code in ((bill, 403), (anon, 401)):
        assert who.get(P).status_code == code
        assert who.get(one).status_code == code
        assert who.get(f"{one}/pdf").status_code == code
        assert who.post(f"{one}/sign", json=data).status_code == code
        assert who.post(f"{one}/decline", json={}).status_code == code


def test_drafts_and_other_clients_quotes_look_missing(
    signer,
    admin,
    tech,
    prospect,
    rates,
    make_org,  # noqa: F811
):
    draft = approved(tech, prospect)
    other = approved(tech, make_org("Beta LLC", status="prospect")["id"])
    tech.post(f"/api/v1/quotes/{other['id']}/send", json={})
    assert signer.get(P).json() == []
    data = {"name": "Sam", "agree": True, "terms_sha256": "0" * 64}
    for q in (draft, other):
        assert signer.get(f"{P}/{q['id']}").status_code == 404
        assert signer.get(f"{P}/{q['id']}/pdf").status_code == 404
        assert signer.post(f"{P}/{q['id']}/sign", json=data).status_code == 404
        assert signer.post(f"{P}/{q['id']}/decline", json={}).status_code == 404


def test_the_database_keeps_signatures_fixed_and_per_client(signer, sent, make_org):
    signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"]))
    other = make_org("Beta LLC")["id"]
    db = new_session()
    try:
        set_org_scope(db, str(other))
        assert db.execute(text("SELECT count(*) FROM quote_signatures")).scalar_one() == 0
        set_org_scope(db, "all")
        assert db.execute(text("SELECT count(*) FROM quote_signatures")).scalar_one() == 1
        with pytest.raises(Exception, match="permission denied"):
            db.execute(text("UPDATE quote_signatures SET signer_name = 'X'"))
    finally:
        db.rollback()
        db.close()


def test_the_quote_email_links_to_signing_only_for_someone_who_can(
    signer,
    admin,
    tech,
    prospect,
    rates,
    owner_engine,  # noqa: F811
):
    def send(to):
        q = approved(tech, prospect)
        r = tech.post(
            f"/api/v1/quotes/{q['id']}/send", json={"send_email": True, "to_emails": [to]}
        )
        assert r.status_code == 200, r.text
        with owner_engine.connect() as c:
            sql = "SELECT body_text FROM email_messages WHERE subject LIKE 'Managed%' ORDER BY id"
            return q["id"], c.execute(text(sql)).scalars().all()[-1]

    qid, mail = send("Sam@newco.com")
    assert f"/portal/quotes/{qid}" in mail
    assert "/portal/" not in send("nina@newco.com")[1]
    admin.patch("/api/v1/settings", json={"portal_enabled": False})
    assert "/portal/" not in send("sam@newco.com")[1]


# ---- what the signature covers ----
def test_the_fingerprint_can_be_recomputed_from_what_is_stored(signer, sent, admin, owner_engine):
    page = signer.get(f"{P}/{sent['id']}").json()
    assert signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"])).status_code == 201
    admin.patch("/api/v1/settings", json={"company_name": "Renamed MSP"})
    with owner_engine.connect() as c:
        raw, digest = c.execute(
            text("SELECT signed_terms, terms_sha256 FROM quote_signatures")
        ).one()
    assert hashlib.sha256(raw.encode()).hexdigest() == digest == page["terms_sha256"]
    terms, consent = json.loads(raw)
    assert terms["price_cents"] == 157500 and consent == page["consent_text"]
    # nothing is signed that the page did not give them to read, except a sum of what it did
    assert set(terms) - set(page) == {"uplift_bp"}


@pytest.mark.parametrize("name", ["Łukasz Žižka", "Γιώργος Ильин", "José O’Neil"])
def test_names_print_in_the_signed_pdf(signer, sent, name):
    r = signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"], name=name))
    assert r.status_code == 201 and r.json()["signed_by"] == name
    assert undrawable(name) == ""


@pytest.mark.parametrize("field", ["name", "title"])
@pytest.mark.parametrize("value", ["李雷 Li", "דוד לוי"])
def test_a_name_the_pdf_cannot_show_is_refused(signer, sent, field, value):
    r = signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"], **{field: value}))
    assert r.status_code == 409 and value[0] in r.json()["detail"]
    assert signer.get(f"{P}/{sent['id']}").json()["status"] == "open"


def test_a_price_change_cannot_be_signed_once_it_should_have_started(
    signer,
    sent,
    client_agreement,
    owner_engine,
):
    def start(on):
        with owner_engine.begin() as c:
            c.execute(text("ALTER TABLE quotes DISABLE TRIGGER USER"))
            c.execute(
                text(
                    "UPDATE quotes SET kind = 'reprice', agreement_id = :a, effective_date = :d "
                    "WHERE id = :i"
                ),
                {"d": on, "i": sent["id"], "a": client_agreement["id"]},
            )
            c.execute(text("ALTER TABLE quotes ENABLE TRIGGER USER"))

    start(biz_today())
    assert signer.get(f"{P}/{sent['id']}").json()["status"] == "expired"
    r = signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"]))
    assert r.status_code == 409 and "expired" in r.json()["detail"]
    start(biz_today() + timedelta(days=1))
    assert signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"])).status_code == 201


def test_the_effective_date_of_a_sent_quote_is_fixed(sent):
    db = new_session()
    try:
        set_org_scope(db, "all")
        with pytest.raises(DBAPIError, match="revise it instead"):
            db.execute(text("UPDATE quotes SET effective_date = '2030-01-01'"))
    finally:
        db.rollback()
        db.close()


def test_the_quote_report_does_not_expire_a_signed_quote(signer, sent, biller, owner_engine):
    def totals():
        return biller.get("/api/v1/reports/quotes").json()["totals"]

    assert signer.post(f"{P}/{sent['id']}/sign", json=body(signer, sent["id"])).status_code == 201
    expire(owner_engine, sent["id"])
    assert (totals()["open"], totals()["expired"]) == (1, 0)


# ---- email changes on portal contacts need an admin ----
def sam(admin, org):
    contacts = admin.get(f"/api/v1/organizations/{org}/contacts").json()
    return next(c for c in contacts if c["name"] == "Sam Signer")


def test_email_changes_on_portal_contacts_need_an_admin(
    signer, admin, tech, prospect, link_emails, owner_engine
):
    c = sam(admin, prospect)
    url = f"/api/v1/contacts/{c['id']}"
    r = tech.patch(url, json={"email": "other@newco.com"})
    assert r.status_code == 403 and "Only an admin" in r.json()["detail"]
    # the rest of the contact, and the same address, stay open to staff
    assert tech.patch(url, json={"phone": "555", "email": "SAM@newco.com"}).status_code == 200
    assert signer.get(P).status_code == 200

    with owner_engine.begin() as con:
        con.execute(text("UPDATE contacts SET entra_oid = 'oid-1' WHERE name = 'Sam Signer'"))
    anon = anon_client()
    anon.post("/api/v1/portal/login-link", json={"email": "sam@newco.com"})
    unused = token_for(link_emails, "SAM@newco.com")
    # asking to keep signing in the same request does not keep it
    r = admin.patch(url, json={"email": "new@newco.com", "portal_quotes": True})
    assert r.status_code == 200 and r.json()["portal_access"] is True
    assert r.json()["portal_quotes"] is False and r.json()["entra_linked"] is False
    assert signer.get("/api/v1/portal/me").status_code == 401
    assert anon.post("/api/v1/portal/verify", json={"token": unused}).status_code >= 400
    assert admin.patch(url, json={"portal_quotes": True}).json()["portal_quotes"] is True


def test_a_contact_without_access_starts_over_with_a_new_email(signer, admin, tech, prospect):
    c = sam(admin, prospect)
    url = f"/api/v1/contacts/{c['id']}"
    assert tech.patch(url, json={"portal_access": False}).status_code == 200
    r = tech.patch(url, json={"email": "other@newco.com"})
    assert r.status_code == 200 and r.json()["portal_quotes"] is False
    assert tech.patch(url, json={"portal_access": True}).status_code == 403


def test_api_keys_cannot_manage_portal_contacts(signer, admin, prospect):
    c = sam(admin, prospect)
    r = admin.post("/api/v1/api-keys", json={"name": "k", "permissions": ["org:read", "org:write"]})
    assert r.status_code == 201, r.text
    key = anon_client()
    key.headers["Authorization"] = f"Bearer {r.json()['token']}"
    url = f"/api/v1/contacts/{c['id']}"
    assert key.patch(url, json={"phone": "555"}).status_code == 200
    assert key.patch(url, json={"email": "other@newco.com"}).status_code == 403
    assert key.patch(url, json={"portal_org_tickets": True}).status_code == 403
