"""Inbound mail that cannot be processed is set aside instead of being retried forever."""

import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.exc import TimeoutError as PoolTimeout

from app.mail import ingest, quarantine
from app.mail.graph import GraphClient, GraphError, InboundAttachment, parse_message
from tests.mailfakes import MAILBOX, FakeMail, msg

URL = "/api/v1/mail/set-aside"


@pytest.fixture
def mail():
    return FakeMail()


def poll(mail):
    return ingest.poll_once(mail, MAILBOX)


def add_bad(mail, **kw):
    """A message whose attachments can never be fetched."""
    return mail.add(msg(**kw), [InboundAttachment("a", "a.txt", None, 1, b"x")])


def fail_with(mail, exc):
    def boom(message_id, max_bytes):
        raise exc

    mail.get_attachments = boom


def set_aside(mail, **kw):
    fail_with(mail, RuntimeError("secret detail"))
    m = add_bad(mail, **kw)
    outcomes = [poll(mail) for _ in range(quarantine.MAX_INGEST_ATTEMPTS)]
    assert outcomes == [{"failed": 1}] * 4 + [{"quarantined": 1}]
    return m


def test_message_is_set_aside_after_five_failures_and_not_tried_again(mail, admin, org_ctx):
    m = set_aside(mail, subject="Cursed")
    assert m.id in mail.read
    assert poll(mail) == {}
    [row] = admin.get(URL).json()
    assert row["subject"] == "Cursed" and row["from_email"] == "pat@acme.com"
    assert row["status"] == "quarantined" and row["attempts"] == 5
    assert "secret detail" not in row["error"]
    assert admin.get("/api/v1/mail/status").json()["inbound_set_aside"] == 1
    assert admin.get("/api/v1/dashboard").json()["counts"]["mail_set_aside"] == 1
    events = admin.get("/api/v1/audit", params={"action": "email.set_aside"}).json()["items"]
    assert len(events) == 1


def test_other_mail_still_arrives_and_health_recovers(mail, admin, org_ctx):
    set_aside(mail)
    mail.add(msg(subject="fine"))
    ingest.run_cycle(mail, MAILBOX)
    status = admin.get("/api/v1/mail/status").json()
    assert status["last_error"] is None and status["messages_ingested"] == 1


def test_still_unread_set_aside_message_is_only_marked_read_again(mail, admin, org_ctx):
    mail.fail_mark_read = True
    m = set_aside(mail)
    assert m.id not in mail.read
    mail.fail_mark_read = False
    assert poll(mail) == {} and m.id in mail.read


def test_a_failure_that_clears_up_leaves_nothing_behind(mail, admin, owner, org_ctx):
    add_bad(mail)
    mail.fail_attachments = True
    poll(mail)
    mail.fail_attachments = False
    assert poll(mail) == {"ticket_created": 1}
    assert admin.get(URL).json() == []
    assert owner.execute(text("SELECT status FROM inbound_mail_failures")).scalar_one() == (
        "ingested"
    )


@pytest.mark.parametrize(
    "exc",
    [
        GraphError("503", 503, transient=True),
        GraphError("403", 403, access_denied=True),
        GraphError("token request failed"),
        httpx.ConnectError("no route"),
        OSError("disk full"),
        PoolTimeout("pool is busy"),
    ],
)
def test_an_outage_does_not_use_up_attempts(mail, admin, owner, org_ctx, exc):
    fail_with(mail, exc)
    m = add_bad(mail)
    for _ in range(quarantine.MAX_INGEST_ATTEMPTS + 2):
        assert poll(mail) == {"failed": 1}
    assert m.id not in mail.read
    # ...but a message that still fails a day later is set aside
    owner.execute(
        text("UPDATE inbound_mail_failures SET first_failed_at = :t"),
        {"t": datetime.now(UTC) - timedelta(hours=25)},
    )
    owner.commit()
    assert poll(mail) == {"quarantined": 1}


def test_a_failed_message_opened_in_the_mailbox_is_still_tried_again(mail, admin, org_ctx):
    m = add_bad(mail)
    mail.fail_attachments = True
    assert poll(mail) == {"failed": 1}
    mail.read.add(m.id)  # somebody opened it in Outlook
    mail.fail_attachments = False
    assert poll(mail) == {"ticket_created": 1}
    assert len(admin.get("/api/v1/tickets").json()["items"]) == 1
    assert poll(mail) == {}


@pytest.mark.parametrize("deleted", [False, True])
def test_a_failed_message_that_left_the_unread_list_is_set_aside_in_the_end(
    mail, admin, org_ctx, deleted
):
    m = add_bad(mail, subject="Opened")
    mail.fail_attachments = True
    poll(mail)
    mail.read.add(m.id)
    if deleted:
        mail.inbox.clear()
    outcomes = [poll(mail) for _ in range(quarantine.MAX_INGEST_ATTEMPTS)]
    assert outcomes == [{"failed": 1}] * 3 + [{"quarantined": 1}, {}]
    assert admin.get(URL).json()[0]["subject"] == "Opened"


def test_try_again_ingests_a_fixed_message(mail, admin, org_ctx):
    set_aside(mail, subject="Second chance")
    del mail.get_attachments  # fixed: back to the working fake
    [row] = admin.get(URL).json()
    assert admin.post(f"{URL}/{row['id']}/retry").json()["status"] == "retry_requested"
    assert admin.post(f"{URL}/{row['id']}/retry").status_code == 409
    assert poll(mail) == {"ticket_created": 1}
    assert admin.get(URL).json() == []
    assert admin.get("/api/v1/tickets").json()["items"][0]["subject"] == "Second chance"
    assert poll(mail) == {}


def test_try_again_that_fails_goes_straight_back(mail, admin, org_ctx):
    set_aside(mail)
    [row] = admin.get(URL).json()
    admin.post(f"{URL}/{row['id']}/retry")
    assert poll(mail) == {"quarantined": 1}
    assert admin.get(URL).json()[0]["status"] == "quarantined"


def test_try_again_when_the_message_was_deleted_from_the_mailbox(mail, admin, org_ctx):
    set_aside(mail, subject="Gone")
    mail.inbox.clear()
    [row] = admin.get(URL).json()
    admin.post(f"{URL}/{row['id']}/retry")
    assert poll(mail) == {"quarantined": 1}
    [row] = admin.get(URL).json()
    assert row["error"] == "Graph error 404" and row["subject"] == "Gone"


def test_try_again_waits_out_an_outage(mail, admin, org_ctx):
    set_aside(mail)
    [row] = admin.get(URL).json()
    admin.post(f"{URL}/{row['id']}/retry")
    fail_with(mail, GraphError("503", 503, transient=True))
    assert poll(mail) == {"failed": 1}
    assert admin.get(URL).json()[0]["status"] == "retry_requested"
    # it can be given up on even while the outage lasts
    assert admin.post(f"{URL}/{row['id']}/dismiss").json()["status"] == "dismissed"
    assert poll(mail) == {}


def test_dismiss_is_final_and_admin_only(mail, admin, login, org_ctx):
    set_aside(mail)
    [row] = admin.get(URL).json()
    tech = login("tech")
    assert tech.get(URL).status_code == 403
    assert tech.post(f"{URL}/{row['id']}/retry").status_code == 403
    assert tech.post(f"{URL}/{row['id']}/dismiss").status_code == 403
    assert tech.get("/api/v1/dashboard").json()["counts"]["mail_set_aside"] == 0
    assert admin.post(f"{URL}/999/dismiss").status_code == 404
    assert admin.post(f"{URL}/{row['id']}/dismiss").json()["status"] == "dismissed"
    assert admin.get(URL).json() == []
    assert admin.post(f"{URL}/{row['id']}/retry").status_code == 409
    mail.read.clear()
    assert poll(mail) == {}


# ---- the real Graph client: malformed messages ----
GOOD = {
    "id": "GOOD",
    "subject": "Fine",
    "from": {"emailAddress": {"address": "pat@acme.com"}},
    "body": {"content": "nul \x00 and surrogate \ud800 here"},
}
BROKEN = {**GOOD, "id": "BROKEN", "subject": "Odd", "receivedDateTime": "not a date"}


def graph(messages):
    read = []

    def handler(request):
        if request.url.host == "login.microsoftonline.com":
            return httpx.Response(200, json={"access_token": "t"})
        if request.method == "PATCH":
            read.append(request.url.path.rsplit("/", 1)[-1])
            return httpx.Response(200, json={})
        if request.url.path.endswith("/inbox/messages"):
            unread = [m for m in messages if m.get("id") not in read]
            # json.dumps escapes the lone surrogate, as Graph does; httpx's own json= cannot
            return httpx.Response(200, content=json.dumps({"value": unread}))
        return httpx.Response(200, content=json.dumps(messages[0]))

    http = httpx.Client(transport=httpx.MockTransport(handler))
    return GraphClient("t", "c", "s", MAILBOX, http=http), read


def test_a_malformed_message_does_not_hide_the_inbox_and_is_set_aside(admin, org_ctx):
    client, read = graph([BROKEN, GOOD, {"subject": "no id"}])
    assert ingest.poll_once(client, MAILBOX) == {"failed": 1, "ticket_created": 1}
    for _ in range(3):
        assert ingest.poll_once(client, MAILBOX) == {"failed": 1}
    assert ingest.poll_once(client, MAILBOX) == {"quarantined": 1}
    assert read == ["GOOD", "BROKEN"]
    [row] = admin.get(URL).json()
    assert row["subject"] == "Odd" and row["from_email"] == "pat@acme.com"
    assert "could not be read" in row["error"]
    assert client.get_message("BROKEN").unreadable


@pytest.mark.parametrize(
    "odd",
    [
        {"from": {"emailAddress": {"address": 5}}},
        {"body": {"content": ["not", "text"]}},
        {"subject": {"not": "text"}},
        {"internetMessageHeaders": [{"name": "Auto-Submitted", "value": 1}]},
    ],
    ids=lambda odd: next(iter(odd)),
)
def test_a_field_that_is_not_text_is_flagged_never_ignored_or_blanked(admin, org_ctx, odd):
    client, _ = graph([{**GOOD, "id": "ODD", **odd}])
    outcomes = [ingest.poll_once(client, MAILBOX) for _ in range(5)]
    assert outcomes == [{"failed": 1}] * 4 + [{"quarantined": 1}]
    [row] = admin.get(URL).json()
    assert "could not be read" in row["error"]
    assert admin.get("/api/v1/tickets").json()["items"] == []


def test_a_header_without_a_value_is_left_out(admin, org_ctx):
    raw = {**GOOD, "internetMessageHeaders": [{"name": "Auto-Submitted", "value": None}]}
    assert parse_message(raw).headers == {}
    client, _ = graph([raw])
    assert ingest.poll_once(client, MAILBOX) == {"ticket_created": 1}


def test_missing_text_is_simply_empty():
    m = parse_message({"id": "X", "subject": None, "body": {"content": None}, "from": None})
    assert (m.subject, m.body_text, m.from_email) == ("", "", None)
