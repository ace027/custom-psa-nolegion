"""Security reports: kept as made, one per quarter on their own, and only for the right client."""

from datetime import date

import pytest
from sqlalchemy import text

from app import security_report
from app.db import new_session, set_org_scope
from app.deps import Ctx
from app.scope import Scope
from tests.test_portal import add_contact, link_emails, portal_on, sign_in, token_for  # noqa: F401
from tests.test_portal_security import allow, org  # noqa: F401
from tests.vendorfakes import vendors  # noqa: F401

URL = "/api/v1/security/reports"
PORTAL = "/api/v1/portal/security/reports"


def make(c, org):  # noqa: F811
    r = c.post(URL, json={"organization_id": org["id"]})
    assert r.status_code == 201, r.text
    return r.json()


def quarterly():
    with new_session() as db:
        set_org_scope(db, "all")
        n = security_report.make_quarterly(Ctx(db=db, user=None, scope=Scope.all()))
        db.commit()
        return n


def test_a_report_stays_as_it_was_made(admin, org, owner):  # noqa: F811
    first = make(admin, org)
    assert first["quarter"] is None and first["created_by_name"]
    pdf = admin.get(f"{URL}/{first['id']}/pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert 'filename="Security-report-' in pdf.headers["content-disposition"]
    for said in (b"SECURITY REPORT", b"No score", b"What we do not measure", b"Not measured"):
        assert said in pdf.content, said
    assert b"first report" in pdf.content and b"PC-" not in pdf.content

    # PC-QUIET is gone, so the next report shows one less and the first one does not change
    owner.execute(text("UPDATE assets SET retired_at = now() WHERE name = 'PC-QUIET'"))
    second = make(admin, org)
    assert admin.get(f"{URL}/{first['id']}/pdf").content == pdf.content
    assert b"(-1)" in admin.get(f"{URL}/{second['id']}/pdf").content
    rows = admin.get(URL, params={"organization_id": org["id"]}).json()
    assert [r["id"] for r in rows] == [second["id"], first["id"]]


def test_reports_can_not_be_changed(admin, org):  # noqa: F811
    from sqlalchemy.exc import ProgrammingError

    make(admin, org)
    for change in ("UPDATE security_reports SET quarter = now()", "DELETE FROM security_reports"):
        with new_session() as db:
            set_org_scope(db, "all")
            with pytest.raises(ProgrammingError):
                db.execute(text(change))


def test_one_report_per_quarter_for_published_clients(admin, org, monkeypatch):  # noqa: F811
    assert quarterly() == 0  # not published
    url = f"/api/v1/organizations/{org['id']}/security-sharing"
    admin.put(url, json={"published": True})
    monkeypatch.setattr(security_report, "today", lambda ctx: date(2026, 12, 30))
    assert (quarterly(), quarterly()) == (1, 0)
    monkeypatch.setattr(security_report, "today", lambda ctx: date(2027, 1, 1))
    assert quarterly() == 1
    rows = admin.get(URL, params={"organization_id": org["id"]}).json()
    assert [r["quarter"] for r in rows] == ["2027-01-01", "2026-10-01"]
    assert rows[0]["created_by_name"] is None


def test_no_quarterly_report_from_old_numbers(admin, org, owner):  # noqa: F811
    admin.put(f"/api/v1/organizations/{org['id']}/security-sharing", json={"published": True})
    owner.execute(text("UPDATE integrations SET last_sync_at = now() - interval '19 days'"))
    assert quarterly() == 0
    # a person can still make one; it says that the numbers are old
    pdf = admin.get(f"{URL}/{make(admin, org)['id']}/pdf").content
    assert b"old or missing" in pdf


def test_one_failing_client_does_not_stop_the_others(admin, make_org, org, owner, monkeypatch):  # noqa: F811
    other = make_org("Globex")
    owner.execute(text("UPDATE organizations SET security_published = true"))
    real, asked = security_report.summary, []

    def summary(ctx, organization_id):
        asked.append(organization_id)
        if organization_id == other["id"]:
            raise RuntimeError("boom")
        return real(ctx, organization_id)

    monkeypatch.setattr(security_report, "summary", summary)
    assert quarterly() == 1 and other["id"] in asked


def test_a_contact_downloads_only_their_own_reports(admin, make_org, org, sign_in, owner):  # noqa: F811
    other = make_org("Globex")
    theirs, mine = make(admin, other), make(admin, org)
    allow(admin, org)
    c = sign_in("pat@acme.com")
    assert [r["id"] for r in c.get(PORTAL).json()] == [mine["id"]]
    assert "created_by_name" not in c.get(PORTAL).json()[0]
    assert c.get(f"{PORTAL}/{mine['id']}/pdf").content.startswith(b"%PDF")
    assert c.get(f"{PORTAL}/{theirs['id']}/pdf").status_code == 404
    got = "SELECT count(*) FROM audit_log WHERE action = 'portal.security_report_downloaded'"
    assert owner.execute(text(got)).scalar_one() == 1


def test_reports_need_the_same_switches_as_the_page(admin, org, sign_in):  # noqa: F811
    mine = make(admin, org)
    allow(admin, org, published=False)
    c = sign_in("pat@acme.com")
    assert c.get(PORTAL).status_code == 403
    assert c.get(f"{PORTAL}/{mine['id']}/pdf").status_code == 403


def test_unknown_reports_and_clients(admin):
    assert admin.get(URL, params={"organization_id": 999}).status_code == 404
    assert admin.post(URL, json={"organization_id": 999}).status_code == 404
    assert admin.get(f"{URL}/999/pdf").status_code == 404


def test_a_client_without_devices_is_not_all_clear(admin, make_org, vendors):  # noqa: F811
    pdf = admin.get(f"{URL}/{make(admin, make_org('Globex'))['id']}/pdf").content
    assert b"nothing is measured" in pdf and b"Devices measured: not measured" in pdf
    assert b"Backups" in pdf and b"Open monitoring alerts" in pdf
