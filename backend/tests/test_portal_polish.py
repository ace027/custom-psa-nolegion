"""Phase 14 portal polish: attachments, contact self-service and CSV export."""

import base64

import pytest

from app.config import get_settings
from tests.test_assets_api import portal_setup, synced  # noqa: F401
from tests.test_payments import final_invoice
from tests.test_portal import (  # noqa: F401
    add_contact,
    link_emails,
    portal_on,
    sign_in,
    two_clients,
)
from tests.vendorfakes import vendors  # noqa: F401

API = "/api/v1/portal"


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


@pytest.fixture(autouse=True)
def files_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "attachments_dir", str(tmp_path))
    return tmp_path


def mk_ticket(admin, org, contact, subject="Printer"):
    r = admin.post(
        "/api/v1/tickets", json={"organization_id": org, "contact_id": contact, "subject": subject}
    )
    assert r.status_code == 201, r.text
    return r.json()


def upload(client, ticket_id, name="notes.txt", data=b"hello"):
    return client.post(
        f"{API}/tickets/{ticket_id}/attachments",
        json={"filename": name, "content_base64": b64(data)},
    )


def actions(admin, action):
    return admin.get("/api/v1/audit", params={"action": action}).json()["items"]


@pytest.fixture
def world(admin, sign_in, two_clients):
    a, b = two_clients
    pat = add_contact(admin, a, "Pat", "pat@acme.com")
    bea = add_contact(admin, b, "Bea", "bea@beta.com")
    return dict(a=a, b=b, pat=pat, bea=bea, ticket=mk_ticket(admin, a, pat["id"]))


# ---- attachments ----
def test_upload_list_download_round_trip(admin, sign_in, world, files_dir):
    p = sign_in("pat@acme.com")
    r = upload(p, world["ticket"]["id"], data=b"hello world")
    assert r.status_code == 201, r.text
    body = r.json()
    assert set(body) == {"id", "filename", "size_bytes", "created_at", "scan_status"}
    assert body["filename"] == "notes.txt" and body["size_bytes"] == 11
    assert len([f for f in files_dir.rglob("*") if f.is_file()]) == 1
    listed = p.get(f"{API}/tickets/{world['ticket']['id']}/attachments").json()
    assert [x["id"] for x in listed] == [body["id"]]
    d = p.get(f"{API}/attachments/{body['id']}/download")
    assert d.status_code == 200 and d.content == b"hello world"
    assert d.headers["content-type"] == "application/octet-stream"
    assert d.headers["x-content-type-options"] == "nosniff"
    assert "attachment" in d.headers["content-disposition"]
    row = actions(admin, "portal.attachment_upload")[0]
    assert row["detail"]["contact_id"] == world["pat"]["id"] and row["detail"]["size"] == 11


def test_rolled_back_upload_leaves_no_file(admin, sign_in, world, files_dir, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("audit down")

    monkeypatch.setattr("app.portal_files.audit.record", boom)
    p = sign_in("pat@acme.com")
    with pytest.raises(RuntimeError, match="audit down"):
        upload(p, world["ticket"]["id"])
    assert [f for f in files_dir.rglob("*") if f.is_file()] == []


def test_savepoint_rollback_during_upload_keeps_the_file(
    admin, sign_in, world, files_dir, monkeypatch
):
    # notifications.notify guards duplicates with a savepoint; rolling one back must not delete
    # a file whose attachment row still commits.
    from app import audit

    real = audit.record

    def with_savepoint_rollback(db, *a, **k):
        try:
            with db.begin_nested():
                raise ValueError("duplicate")
        except ValueError:
            pass
        return real(db, *a, **k)

    monkeypatch.setattr("app.portal_files.audit.record", with_savepoint_rollback)
    p = sign_in("pat@acme.com")
    att = upload(p, world["ticket"]["id"]).json()
    assert [f for f in files_dir.rglob("*") if f.is_file()] != []
    assert admin.get(f"/api/v1/attachments/{att['id']}/download").content == b"hello"


def test_upload_is_visible_to_staff_with_source_and_uploader(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    upload(p, world["ticket"]["id"])
    rows = admin.get(f"/api/v1/tickets/{world['ticket']['id']}/attachments").json()
    assert (rows[0]["source"], rows[0]["uploaded_by_name"]) == ("portal", "Pat")
    d = admin.get(f"/api/v1/attachments/{rows[0]['id']}/download")
    assert d.status_code == 200 and d.content == b"hello"


def test_upload_validation(admin, sign_in, world, monkeypatch):
    p = sign_in("pat@acme.com")
    tid = world["ticket"]["id"]
    monkeypatch.setattr(get_settings(), "max_attachment_bytes", 100)
    assert upload(p, tid, data=b"x" * 101).status_code == 413
    assert upload(p, tid, data=b"x" * 100).status_code == 201
    huge = p.post(
        f"{API}/tickets/{tid}/attachments",
        json={"filename": "a.txt", "content_base64": "A" * 5000},
    )
    assert huge.status_code == 413
    assert upload(p, tid, name="run.exe").status_code == 415
    assert upload(p, tid, name="noext").status_code == 415
    bad = p.post(
        f"{API}/tickets/{tid}/attachments",
        json={"filename": "a.txt", "content_base64": "!!not base64!!"},
    )
    assert bad.status_code == 422
    assert upload(p, tid, data=b"").status_code == 422


def test_oversized_body_is_rejected_before_parsing(admin, sign_in, world, monkeypatch):
    p = sign_in("pat@acme.com")
    url = f"{API}/tickets/{world['ticket']['id']}/attachments"
    monkeypatch.setattr(get_settings(), "max_attachment_bytes", 100)
    big = b'{"filename": "a.txt", "content_base64": "' + b"A" * 5000 + b'"}'
    hdr = {"content-type": "application/json"}
    # declared Content-Length over the cap
    assert p.post(url, content=big, headers=hdr).status_code == 413

    # chunked body (no Content-Length) is counted as it streams
    def chunks():
        for i in range(0, len(big), 500):
            yield big[i : i + 500]

    assert p.post(url, content=chunks(), headers=hdr).status_code == 413
    assert upload(p, world["ticket"]["id"], data=b"x" * 100).status_code == 201


def test_raising_the_setting_raises_the_cap(admin, sign_in, world, monkeypatch):
    p = sign_in("pat@acme.com")
    monkeypatch.setattr(get_settings(), "max_attachment_bytes", 20 * 1024 * 1024)
    assert upload(p, world["ticket"]["id"], data=b"x" * (11 * 1024 * 1024)).status_code == 201


def test_upload_reopens_and_notifies_the_assignee(admin, sign_in, login, world, owner_engine):
    from sqlalchemy import text

    tech = login("tech")
    tid = world["ticket"]["id"]
    admin.patch(
        f"/api/v1/tickets/{tid}",
        json={"assignee_id": tech.user["id"], "status": "waiting_on_customer"},
    )
    p = sign_in("pat@acme.com")
    assert upload(p, tid, name="screenshot.png", data=b"\x89PNG data").status_code == 201
    assert admin.get(f"/api/v1/tickets/{tid}").json()["status"] == "open"
    row = actions(admin, "portal.attachment_upload")[0]
    assert (row["detail"]["status_before"], row["detail"]["status_after"]) == (
        "waiting_on_customer",
        "open",
    )
    with owner_engine.connect() as c:
        mails = c.execute(
            text("SELECT to_emails->>0 FROM email_messages WHERE subject LIKE 'PSA: ticket%'")
        ).scalars()
        assert tech.user["email"] in list(mails)


def test_upload_on_unassigned_active_ticket_keeps_status(admin, sign_in, world):
    tid = world["ticket"]["id"]
    before = admin.get(f"/api/v1/tickets/{tid}").json()["status"]
    p = sign_in("pat@acme.com")
    assert upload(p, tid).status_code == 201
    assert admin.get(f"/api/v1/tickets/{tid}").json()["status"] == before == "new"


def test_closed_ticket_accepts_upload_and_reopens(admin, sign_in, world):
    tid = world["ticket"]["id"]
    admin.patch(f"/api/v1/tickets/{tid}", json={"status": "closed"})
    assert upload(sign_in("pat@acme.com"), tid).status_code == 201
    assert admin.get(f"/api/v1/tickets/{tid}").json()["status"] == "open"


def test_hourly_upload_limit(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    codes = [upload(p, world["ticket"]["id"], data=b"x").status_code for _ in range(21)]
    assert codes[:20] == [201] * 20 and codes[20] == 429


def test_rate_limit_is_checked_before_decoding(admin, sign_in, world, monkeypatch):
    from app import portal_files

    p = sign_in("pat@acme.com")
    for _ in range(20):
        assert upload(p, world["ticket"]["id"], data=b"x").status_code == 201

    def must_not_decode(*args, **kwargs):
        raise AssertionError("decoded before the rate limit was checked")

    monkeypatch.setattr(portal_files, "_decode", must_not_decode)
    assert upload(p, world["ticket"]["id"], data=b"x" * 50).status_code == 429


def test_org_storage_quota(admin, sign_in, world, monkeypatch):
    from app import portal_files

    monkeypatch.setattr(get_settings(), "portal_org_storage_bytes", 10)
    p = sign_in("pat@acme.com")
    assert upload(p, world["ticket"]["id"], data=b"x" * 8).status_code == 201
    calls = []
    real = portal_files._decode
    monkeypatch.setattr(portal_files, "_decode", lambda *a: calls.append(1) or real(*a))
    r = upload(p, world["ticket"]["id"], data=b"x" * 8)
    assert r.status_code == 413
    assert r.json()["detail"] == "This client's file storage is full. Contact us."
    assert calls == []  # refused from the encoded length, without decoding
    # the quota is per client: another organization still has room
    bea_ticket = mk_ticket(admin, world["b"], world["bea"]["id"])
    assert upload(sign_in("bea@beta.com"), bea_ticket["id"], data=b"x" * 8).status_code == 201


def test_filename_is_sanitised(admin, sign_in, world, files_dir):
    p = sign_in("pat@acme.com")
    r = upload(p, world["ticket"]["id"], name="../../etc/passwd.txt")
    assert r.status_code == 201 and r.json()["filename"] == "passwd.txt"
    r = upload(p, world["ticket"]["id"], name="..\\..\\secret.txt")
    assert r.json()["filename"] == "secret.txt"
    assert all(files_dir in f.parents for f in files_dir.rglob("*"))
    assert upload(p, world["ticket"]["id"], name="../../etc/passwd").status_code == 415


def test_attachments_are_isolated(admin, sign_in, world, two_clients):
    a = world["a"]
    boss = add_contact(admin, a, "Boss", "boss@acme.com", all_tickets=True)
    colleague = add_contact(admin, a, "Col", "col@acme.com")
    tid = world["ticket"]["id"]
    att = upload(sign_in("pat@acme.com"), tid).json()

    bea = sign_in("bea@beta.com")
    assert upload(bea, tid).status_code == 404
    assert bea.get(f"{API}/tickets/{tid}/attachments").status_code == 404
    assert bea.get(f"{API}/attachments/{att['id']}/download").status_code == 404

    col = sign_in("col@acme.com")  # same client, but without whole-client ticket visibility
    assert upload(col, tid).status_code == 404
    assert col.get(f"{API}/tickets/{tid}/attachments").status_code == 404
    assert col.get(f"{API}/attachments/{att['id']}/download").status_code == 404
    assert colleague["id"] != boss["id"]

    boss_c = sign_in("boss@acme.com")
    assert boss_c.get(f"{API}/attachments/{att['id']}/download").status_code == 200


def test_email_attachments_stay_internal(admin, sign_in, world, owner, files_dir):
    from sqlalchemy import text

    tid = world["ticket"]["id"]
    em = owner.execute(
        text(
            "INSERT INTO email_messages (direction, organization_id, subject, send_status) "
            "VALUES ('in', :o, 's', 'sent') RETURNING id"
        ),
        {"o": world["a"]},
    ).scalar()
    (files_dir / str(tid)).mkdir()
    (files_dir / str(tid) / "k").write_bytes(b"secret")
    att = owner.execute(
        text(
            "INSERT INTO attachments (email_message_id, ticket_id, organization_id, filename, "
            "size_bytes, sha256, storage_key) VALUES (:e, :t, :o, 'mail.txt', 6, 'x', :k) "
            "RETURNING id"
        ),
        {"e": em, "t": tid, "o": world["a"], "k": f"{tid}/k"},
    ).scalar()
    p = sign_in("pat@acme.com")
    assert p.get(f"{API}/tickets/{tid}/attachments").json() == []
    assert p.get(f"{API}/attachments/{att}/download").status_code == 404
    assert admin.get(f"/api/v1/attachments/{att}/download").status_code == 200


# ---- contact self-service ----
def test_contact_edits_their_details(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    r = p.patch(
        f"{API}/me/contact", json={"name": "  Patricia ", "phone": "555-0100", "title": "CFO"}
    )
    assert r.status_code == 200 and r.json()["contact_name"] == "Patricia"
    assert r.json()["email"] == "pat@acme.com"
    staff = admin.get(f"/api/v1/organizations/{world['a']}/contacts").json()
    pat = next(c for c in staff if c["id"] == world["pat"]["id"])
    assert (pat["name"], pat["phone"], pat["title"]) == ("Patricia", "555-0100", "CFO")
    row = actions(admin, "portal.contact_update")[0]
    assert row["detail"]["organization_id"] == world["a"]
    assert row["before"]["name"] == "Pat" and row["after"]["name"] == "Patricia"
    r = p.patch(f"{API}/me/contact", json={"name": "Patricia", "phone": None, "title": None})
    assert r.status_code == 200


def test_contact_patch_rejects_email_and_bad_values(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    for body in (
        {"name": "Pat", "email": "evil@x.com"},
        {"name": "Pat", "portal_access": True},
        {"name": "   "},
        {"name": "x" * 201},
        {"name": "Pat", "phone": "1" * 51},
        {"name": "Pat", "title": "t" * 101},
    ):
        assert p.patch(f"{API}/me/contact", json=body).status_code == 422, body
    assert p.get(f"{API}/me").json()["email"] == "pat@acme.com"


def test_me_returns_phone_and_title_and_name_only_patch_keeps_them(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    r = p.patch(f"{API}/me/contact", json={"name": "Pat", "phone": "555-0100", "title": "CFO"})
    assert r.status_code == 200
    me = p.get(f"{API}/me").json()
    assert (me["phone"], me["title"]) == ("555-0100", "CFO")
    # the My details page sends back what /me returned, so a name-only change keeps them
    r = p.patch(
        f"{API}/me/contact", json={"name": "Patricia", "phone": me["phone"], "title": me["title"]}
    )
    assert r.status_code == 200
    me = p.get(f"{API}/me").json()
    assert (me["contact_name"], me["phone"], me["title"]) == ("Patricia", "555-0100", "CFO")


def test_contact_patch_changes_only_the_fields_sent(admin, sign_in, world):
    p = sign_in("pat@acme.com")
    assert (
        p.patch(
            f"{API}/me/contact", json={"name": "Pat", "phone": "555-0100", "title": "CFO"}
        ).status_code
        == 200
    )
    # a name-only body keeps the stored phone and title (PATCH, not replace)
    r = p.patch(f"{API}/me/contact", json={"name": "Patricia"})
    assert r.status_code == 200
    me = p.get(f"{API}/me").json()
    assert (me["contact_name"], me["phone"], me["title"]) == ("Patricia", "555-0100", "CFO")
    # a phone-only body keeps the name and title; null clears just that field
    assert p.patch(f"{API}/me/contact", json={"phone": None}).status_code == 200
    me = p.get(f"{API}/me").json()
    assert (me["contact_name"], me["phone"], me["title"]) == ("Patricia", None, "CFO")
    # the name can be left out but not cleared
    for body in ({"name": None}, {"name": ""}):
        assert p.patch(f"{API}/me/contact", json=body).status_code == 422, body
    assert p.get(f"{API}/me").json()["contact_name"] == "Patricia"


# ---- exports ----
def test_ticket_export_is_own_org_only_and_neutralises_formulas(admin, sign_in, world):
    mk_ticket(admin, world["a"], world["pat"]["id"], subject="=HYPERLINK(1)")
    mk_ticket(admin, world["b"], world["bea"]["id"], subject="Beta secret")
    r = sign_in("pat@acme.com").get(f"{API}/export/tickets.csv")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert r.headers["content-disposition"].startswith('attachment; filename="tickets-')
    lines = r.text.strip().split("\r\n")
    assert lines[0] == "number,subject,status,priority,created_at,closed_at"
    assert len(lines) == 3 and "Beta secret" not in r.text
    assert "'=HYPERLINK(1)" in r.text and "\r\n=HYPERLINK" not in r.text
    assert actions(admin, "portal.export")[0]["detail"] == {
        "kind": "tickets",
        "rows": 2,
        "truncated": False,
        "contact_id": world["pat"]["id"],
    }


def test_export_cap_is_signalled_by_header_and_audit(admin, sign_in, world, monkeypatch):
    mk_ticket(admin, world["a"], world["pat"]["id"], subject="Second")
    p = sign_in("pat@acme.com")
    r = p.get(f"{API}/export/tickets.csv")
    assert r.headers["x-export-truncated"] == "false" and len(r.text.strip().split("\r\n")) == 3
    monkeypatch.setattr("app.portal.EXPORT_MAX_ROWS", 1)
    r = p.get(f"{API}/export/tickets.csv")
    assert r.headers["x-export-truncated"] == "true" and len(r.text.strip().split("\r\n")) == 2
    detail = actions(admin, "portal.export")[0]["detail"]
    assert detail["rows"] == 1 and detail["truncated"] is True


def test_ticket_export_respects_contact_visibility(admin, sign_in, world):
    boss = add_contact(admin, world["a"], "Boss", "boss@acme.com", all_tickets=True)
    mk_ticket(admin, world["a"], boss["id"], subject="Boss only")
    assert "Boss only" not in sign_in("pat@acme.com").get(f"{API}/export/tickets.csv").text
    assert "Boss only" in sign_in("boss@acme.com").get(f"{API}/export/tickets.csv").text


def test_invoice_export_is_for_billing_contacts(admin, biller, sign_in, world):
    add_contact(admin, world["a"], "Fin", "fin@acme.com", billing=True)
    final_invoice(biller, world["a"], cents=12345)
    final_invoice(biller, world["b"], cents=99900)
    assert sign_in("pat@acme.com").get(f"{API}/export/invoices.csv").status_code == 403
    r = sign_in("fin@acme.com").get(f"{API}/export/invoices.csv")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.text.strip().split("\r\n")
    assert lines[0] == "number,issue_date,due_date,status,total,balance"
    assert len(lines) == 2 and ",123.45,123.45" in lines[1] and "999.00" not in r.text
    assert actions(admin, "portal.export")[0]["detail"]["kind"] == "invoices"


def test_device_export_needs_sharing(admin, synced, sign_in):  # noqa: F811
    org, contact = portal_setup(admin, synced, published=False, flag=True)
    assert sign_in("pat@acme.com").get(f"{API}/export/devices.csv").status_code == 403
    admin.put(f"/api/v1/organizations/{org['id']}/assets-sharing", json={"published": True})
    r = sign_in("pat@acme.com").get(f"{API}/export/devices.csv")
    assert r.status_code == 200
    lines = r.text.strip().split("\r\n")
    assert lines[0] == "name,kind,manufacturer,model,warranty_end,warranty_status"
    assert len(lines) == 5 and "PC-OLD" in r.text
    assert actions(admin, "portal.export")[0]["detail"]["rows"] == 4


def test_new_endpoints_need_a_portal_session(anon):
    for method, path in (
        ("GET", f"{API}/tickets/1/attachments"),
        ("POST", f"{API}/tickets/1/attachments"),
        ("GET", f"{API}/attachments/1/download"),
        ("PATCH", f"{API}/me/contact"),
        ("GET", f"{API}/export/tickets.csv"),
        ("GET", f"{API}/export/invoices.csv"),
        ("GET", f"{API}/export/devices.csv"),
    ):
        r = anon.request(method, path, json={} if method in ("POST", "PATCH") else None)
        assert r.status_code == 401, path


# ---- client-facing labels, names, support contact, time zone and payments (phase 24) ----
def test_clients_see_plain_status_labels_not_the_admin_ones(admin, sign_in, world):
    tid = world["ticket"]["id"]
    vendor = admin.post(
        "/api/v1/ticket-statuses",
        json={"name": "Parked with vendor", "behavior": "waiting_on_customer"},
    ).json()
    p = sign_in("pat@acme.com")
    assert p.get(f"{API}/tickets/{tid}").json()["status_name"] == "New"
    for body, label in (
        ({"status": "open"}, "In progress"),
        ({"status": "waiting_on_customer"}, "Waiting for you"),
        ({"status_id": vendor["id"]}, "Waiting for you"),  # custom name never shown
        ({"status": "resolved"}, "Resolved"),
        ({"status": "closed"}, "Closed"),
    ):
        assert admin.patch(f"/api/v1/tickets/{tid}", json=body).status_code == 200
        assert p.get(f"{API}/tickets/{tid}").json()["status_name"] == label
    from app.portal import CLIENT_STATUS

    assert CLIENT_STATUS.get("something_new", "In progress") == "In progress"


def test_staff_show_first_name_only(admin, sign_in, world):
    tid = world["ticket"]["id"]
    admin.post(
        f"/api/v1/tickets/{tid}/notes", json={"body": "On it", "visibility": "customer"}
    ).raise_for_status()
    r = sign_in("pat@acme.com").get(f"{API}/tickets/{tid}")
    assert r.json()["notes"][0]["author"] == "admin"
    assert "admin user" not in r.text


def test_requested_by_only_for_contacts_who_see_the_whole_client(admin, sign_in, world):
    a = world["a"]
    boss = add_contact(admin, a, "Boss Person Smith", "boss@acme.com", all_tickets=True)
    mk_ticket(admin, a, boss["id"], "Boss's")
    one = add_contact(admin, a, "Cher", "cher@acme.com")
    mk_ticket(admin, a, one["id"], "Cher's")
    p = sign_in("pat@acme.com").get(f"{API}/tickets").json()
    assert [t["requested_by"] for t in p] == [None]
    rows = {
        t["subject"]: t["requested_by"]
        for t in sign_in("boss@acme.com").get(f"{API}/tickets").json()
    }
    assert rows == {"Printer": "Pat", "Boss's": "Boss S.", "Cher's": "Cher"}


def test_me_and_login_options_carry_support_contact_and_time_zone(admin, sign_in, world):
    from tests.test_portal import anon_client

    admin.patch(
        "/api/v1/settings",
        json={
            "company_name": "Acme IT",
            "support_email": "help@msp.example",
            "support_phone": "555",
        },
    ).raise_for_status()
    me = sign_in("pat@acme.com").get(f"{API}/me").json()
    assert (me["timezone"], me["support_email"], me["support_phone"]) == (
        "America/Chicago",
        "help@msp.example",
        "555",
    )
    opts = anon_client().get(f"{API}/login-options").json()
    assert opts == {
        "sso": False,
        "company_name": "Acme IT",
        "support_email": "help@msp.example",
        "support_phone": "555",
        "link_minutes": get_settings().portal_link_minutes,
    }


def test_invoice_detail_lists_payments_without_voided_ones(admin, biller, sign_in, world):
    a = world["a"]
    add_contact(admin, a, "Bill", "bill@acme.com", billing=True)
    inv = final_invoice(biller, a, 10000)
    first = pay_to(biller, a, inv, 3000, received_on="2026-01-05")
    pay_to(biller, a, inv, 2000, received_on="2026-01-02")
    biller.post(
        f"/api/v1/payment-applications/{first['applications'][0]['id']}/void",
        json={"reason": "Applied to wrong invoice"},
    ).raise_for_status()
    d = sign_in("bill@acme.com").get(f"{API}/invoices/{inv['id']}").json()
    assert d["payments"] == [{"received_on": "2026-01-02", "amount_cents": 2000}]


def pay_to(biller, org, inv, cents, **kw):
    from tests.test_payments import pay

    r = pay(biller, org, cents, [{"invoice_id": inv["id"], "amount_cents": cents}], **kw)
    assert r.status_code == 201, r.text
    return r.json()
