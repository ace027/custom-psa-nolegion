"""A client contact reads, signs or declines a proposal in the portal."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from app.db import new_session, set_org_scope
from tests.conftest import biz_today
from tests.test_portal import add_contact, link_emails, portal_on, sign_in  # noqa: F401
from tests.test_quoting import approved, prospect, rates, tech  # noqa: F401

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
