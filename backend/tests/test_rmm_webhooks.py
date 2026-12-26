"""Signed RMM webhook receiver: Standard Webhooks verification, replay table, secret rotation."""

import base64
import hashlib
import hmac
import json
import time
import uuid
from datetime import UTC, datetime, timedelta

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import db as dbmod
from app import live, rmm_webhooks
from app.config import get_settings
from app.integrations import registry
from app.integrations.base import VendorError
from app.main import app
from tests.conftest import RouteRecorder
from tests.test_rmm_push import RMM, FakeRmm

REF_SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"
REF_ID = "msg_p5jXN8AQM9LWM0D4loKWxJek"
REF_BODY = b'{"test": 2432232314}'
REF_TS = 1614265330
REF_SIG = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE="
SECRET = "whsec_" + base64.b64encode(b"k" * 32).decode()
SECRET_B = "whsec_" + base64.b64encode(b"b" * 32).decode()
SECRET_C = "whsec_" + base64.b64encode(b"c" * 32).decode()
DENIED = {"detail": "invalid signature"}


def sign(secret: str, msg_id: str, ts: int, body: bytes) -> str:
    key = base64.b64decode(secret.removeprefix("whsec_"))
    mac = hmac.new(key, f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()
    return "v1," + base64.b64encode(mac).decode()


def event(msg_id="evt_1", type_="device.updated", id_="d1", client_id=None) -> bytes:
    data = {"id": id_, "url": "/x", "client_id": client_id}
    return json.dumps({"id": msg_id, "type": type_, "data": data}).encode()


def signed(secret=SECRET, msg_id="evt_1", body=None, ts=None) -> tuple[dict, bytes]:
    body = event(msg_id) if body is None else body
    ts = int(time.time()) if ts is None else ts
    headers = {
        "webhook-id": msg_id,
        "webhook-timestamp": str(ts),
        "webhook-signature": sign(secret, msg_id, ts, body),
        "content-type": "application/json",
    }
    return headers, body


@pytest.fixture
def hook():
    """A server-to-server caller: no session cookie and no X-Requested-With header."""
    return TestClient(RouteRecorder(app))


@pytest.fixture
def rmm_id(monkeypatch, admin):
    monkeypatch.setattr(registry, "build_adapter", lambda integration: FakeRmm())
    i = admin.post("/api/v1/integrations", json=RMM)
    assert i.status_code == 201, i.text
    r = admin.post(
        f"/api/v1/integrations/{i.json()['id']}/rmm-webhook-secret", json={"secret": SECRET}
    )
    assert r.status_code == 204, r.text
    return i.json()["id"]


def post(hook, integration_id, headers, body):
    return hook.post(f"/api/v1/rmm/webhooks/{integration_id}", headers=headers, content=body)


def events(owner):
    return owner.execute(
        text("SELECT integration_id, event_id, event_type FROM rmm_webhook_events ORDER BY id")
    ).all()


# ---- verify() unit tests ----

REF_HEADERS = {"webhook-id": REF_ID, "webhook-timestamp": str(REF_TS), "webhook-signature": REF_SIG}
REF_KEYS = [rmm_webhooks.decode_secret(REF_SECRET)]


def at(seconds: int) -> datetime:
    return datetime.fromtimestamp(REF_TS + seconds, UTC)


def test_standard_webhooks_reference_vector():
    assert rmm_webhooks.verify(REF_HEADERS, REF_BODY, REF_KEYS, at(0)) == REF_ID
    upper = {k.upper(): v for k, v in REF_HEADERS.items()}
    assert rmm_webhooks.verify(upper, REF_BODY, REF_KEYS, at(300)) == REF_ID
    assert rmm_webhooks.verify(REF_HEADERS, REF_BODY, REF_KEYS, at(-300)) == REF_ID
    several = {**REF_HEADERS, "webhook-signature": f"v1,AAAA v1a,xyz {REF_SIG}"}
    assert rmm_webhooks.verify(several, REF_BODY, REF_KEYS, at(0)) == REF_ID
    other = [rmm_webhooks.decode_secret(SECRET), *REF_KEYS]
    assert rmm_webhooks.verify(REF_HEADERS, REF_BODY, other, at(0)) == REF_ID


@pytest.mark.parametrize(
    ("headers", "body", "now"),
    [
        (REF_HEADERS, REF_BODY, at(301)),  # stale
        (REF_HEADERS, REF_BODY, at(-301)),  # in the future
        (REF_HEADERS, b'{"test": 2432232315}', at(0)),  # body changed
        ({**REF_HEADERS, "webhook-id": "msg_other"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-timestamp": "abc"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-timestamp": "-1614265330"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-timestamp": " 1614265330"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-timestamp": "9" * 5000}, REF_BODY, at(0)),  # int() would raise
        ({k: v for k, v in REF_HEADERS.items() if k != "webhook-id"}, REF_BODY, at(0)),
        ({k: v for k, v in REF_HEADERS.items() if k != "webhook-timestamp"}, REF_BODY, at(0)),
        ({k: v for k, v in REF_HEADERS.items() if k != "webhook-signature"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-signature": REF_SIG[3:]}, REF_BODY, at(0)),  # no v1, prefix
        ({**REF_HEADERS, "webhook-signature": "v2," + REF_SIG[3:]}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-signature": "v1,!!not-base64!!"}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-signature": ""}, REF_BODY, at(0)),
        ({**REF_HEADERS, "webhook-signature": "v1,\xe9"}, REF_BODY, at(0)),  # non-ASCII: ValueError
    ],
)
def test_verify_rejects(headers, body, now):
    with pytest.raises(rmm_webhooks.BadSignature):
        rmm_webhooks.verify(headers, body, REF_KEYS, now)


def test_verify_rejects_a_wrong_secret_and_no_secret():
    with pytest.raises(rmm_webhooks.BadSignature):
        rmm_webhooks.verify(REF_HEADERS, REF_BODY, [rmm_webhooks.decode_secret(SECRET)], at(0))
    with pytest.raises(rmm_webhooks.BadSignature):
        rmm_webhooks.verify(REF_HEADERS, REF_BODY, [], at(0))


@pytest.mark.parametrize(
    "bad",
    [
        "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",  # no prefix
        "whsec_not base64!",
        "whsec_" + base64.b64encode(b"x" * 23).decode(),  # too short
        "whsec_" + base64.b64encode(b"x" * 65).decode(),  # too long
        "whsec_",
    ],
)
def test_decode_secret_rejects_bad_formats(bad):
    with pytest.raises(ValueError):
        rmm_webhooks.decode_secret(bad)


def test_decode_secret_accepts_24_to_64_bytes():
    for n in (24, 64):
        assert len(rmm_webhooks.decode_secret("whsec_" + base64.b64encode(b"x" * n).decode())) == n


# ---- the public receiver ----


def test_valid_event_is_accepted_without_session_or_csrf_header(hook, rmm_id, owner):
    r = post(hook, rmm_id, *signed())
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ignored"}
    assert events(owner) == [(rmm_id, "evt_1", "device.updated")]


def test_every_authentication_failure_looks_the_same(hook, admin, rmm_id, owner):
    now = int(time.time())
    headers, body = signed()
    failures = [
        (rmm_id, signed(secret=SECRET_B)),  # wrong secret
        (rmm_id, signed(ts=now - 301)),
        (rmm_id, signed(ts=now + 330)),  # the exact limit is in test_verify_rejects: no clock there
        (rmm_id, ({"content-type": "application/json"}, body)),  # no signature headers
        (rmm_id + 999, (headers, body)),  # unknown integration
        (2**70, (headers, body)),  # beyond BIGINT
        (0, (headers, body)),
    ]
    for integration_id, (h, b) in failures:
        r = post(hook, integration_id, h, b)
        assert (r.status_code, r.json()) == (401, DENIED), integration_id
    # a disabled integration
    assert admin.patch(f"/api/v1/integrations/{rmm_id}", json={"enabled": False}).status_code == 200
    r = post(hook, rmm_id, headers, body)
    assert (r.status_code, r.json()) == (401, DENIED)
    assert events(owner) == []


def test_rmm_integration_without_a_secret_refuses(hook, admin, monkeypatch, owner):
    monkeypatch.setattr(registry, "build_adapter", lambda integration: FakeRmm())
    i = admin.post("/api/v1/integrations", json=RMM).json()
    assert i["webhook_secret_set"] is False
    r = post(hook, i["id"], *signed())
    assert (r.status_code, r.json()) == (401, DENIED)


def test_malformed_json_with_a_valid_signature_is_400(hook, rmm_id, owner):
    for body in (b"{not json", b"[1, 2]", b'{"id": "x"}'):
        r = post(hook, rmm_id, *signed(body=body))
        assert r.status_code == 400, body
    assert events(owner) == []


def test_duplicate_event_is_processed_once(hook, rmm_id, owner, monkeypatch):
    calls = []

    def handle(ctx, integration, ev, now):
        calls.append(ev["id"])
        return "ok"

    monkeypatch.setattr(rmm_webhooks, "handle_event", handle)
    headers, body = signed()
    assert post(hook, rmm_id, headers, body).json() == {"status": "ok"}
    assert post(hook, rmm_id, headers, body).json() == {"status": "duplicate"}
    assert post(hook, rmm_id, *signed()).json() == {"status": "duplicate"}  # re-signed, same id
    assert calls == ["evt_1"]


def test_same_event_id_on_two_integrations_is_processed_by_both(hook, admin, rmm_id, owner):
    other = admin.post("/api/v1/integrations", json={**RMM, "name": "Second RMM"}).json()["id"]
    r = admin.post(f"/api/v1/integrations/{other}/rmm-webhook-secret", json={"secret": SECRET_B})
    assert r.status_code == 204
    assert post(hook, rmm_id, *signed()).json() == {"status": "ignored"}
    assert post(hook, other, *signed(secret=SECRET_B)).json() == {"status": "ignored"}
    assert [e[0] for e in events(owner)] == [rmm_id, other]


def test_vendor_error_returns_503_and_the_retry_is_processed(hook, rmm_id, owner, monkeypatch):
    def fail(ctx, integration, ev, now):
        raise VendorError("RMM down")

    monkeypatch.setattr(rmm_webhooks, "handle_event", fail)
    headers, body = signed()
    r = post(hook, rmm_id, headers, body)
    assert r.status_code == 503
    assert "RMM down" not in r.text
    assert events(owner) == []
    monkeypatch.setattr(rmm_webhooks, "handle_event", lambda ctx, i, ev, now: "ok")
    assert post(hook, rmm_id, headers, body).json() == {"status": "ok"}


def padded(size: int) -> bytes:
    head, tail = b'{"id": "evt_big", "type": "device.updated", "pad": "', b'"}'
    return head + b"a" * (size - len(head) - len(tail)) + tail


def test_body_size_limit(hook, rmm_id, owner):
    limit = 64 * 1024
    ok = padded(limit)
    assert len(ok) == limit
    r = post(hook, rmm_id, *signed(msg_id="evt_big", body=ok))
    assert r.status_code == 200, r.text
    big = padded(limit + 1)
    r = post(hook, rmm_id, *signed(msg_id="evt_big2", body=big))
    assert r.status_code == 413
    # chunked, without Content-Length
    headers, _ = signed(msg_id="evt_big3", body=big)
    r = hook.post(
        f"/api/v1/rmm/webhooks/{rmm_id}",
        headers=headers,
        content=iter([big[:40000], big[40000:]]),
    )
    assert r.status_code == 413
    assert [e[1] for e in events(owner)] == ["evt_big"]


# ---- secret storage and rotation ----


def receive_at(integration_id: int, secret: str, now: datetime, msg_id: str) -> dict:
    headers, body = signed(secret=secret, msg_id=msg_id, ts=int(now.timestamp()))
    with dbmod.new_session() as db:
        result = rmm_webhooks.receive(db, integration_id, headers, body, now)
        db.rollback()
        return result


def test_rotation_keeps_the_old_secret_for_24_hours(hook, admin, rmm_id):
    r = admin.post(f"/api/v1/integrations/{rmm_id}/rmm-webhook-secret", json={"secret": SECRET_B})
    assert r.status_code == 204
    now = datetime.now(UTC)
    assert post(hook, rmm_id, *signed(secret=SECRET, msg_id="old")).status_code == 200
    assert post(hook, rmm_id, *signed(secret=SECRET_B, msg_id="new")).status_code == 200
    assert receive_at(rmm_id, SECRET, now + timedelta(hours=23), "a") == {"status": "ignored"}
    with pytest.raises(rmm_webhooks.BadSignature):
        receive_at(rmm_id, SECRET, now + timedelta(hours=24, minutes=1), "b")
    assert receive_at(rmm_id, SECRET_B, now + timedelta(hours=25), "c") == {"status": "ignored"}
    # a second rotation drops the first secret at once
    r = admin.post(f"/api/v1/integrations/{rmm_id}/rmm-webhook-secret", json={"secret": SECRET_C})
    assert r.status_code == 204
    with pytest.raises(rmm_webhooks.BadSignature):
        receive_at(rmm_id, SECRET, now + timedelta(minutes=1), "d")
    assert receive_at(rmm_id, SECRET_B, now + timedelta(minutes=1), "e") == {"status": "ignored"}


def test_previous_until_cannot_be_forged_or_dropped_through_patch(admin, rmm_id):
    admin.post(f"/api/v1/integrations/{rmm_id}/rmm-webhook-secret", json={"secret": SECRET_B})
    until = admin.get("/api/v1/integrations").json()[0]["config"]["webhook_secret_previous_until"]
    r = admin.patch(
        f"/api/v1/integrations/{rmm_id}",
        json={"config": {"app_id_uri": "api://x", "webhook_secret_previous_until": "2999-01-01"}},
    )
    assert r.status_code == 200, r.text
    assert r.json()["config"]["webhook_secret_previous_until"] == until
    r = admin.patch(f"/api/v1/integrations/{rmm_id}", json={"config": {"app_id_uri": "api://y"}})
    assert r.json()["config"]["webhook_secret_previous_until"] == until


def test_replacing_app_credentials_keeps_the_webhook_secret(hook, admin, rmm_id):
    r = admin.patch(f"/api/v1/integrations/{rmm_id}", json={"credentials": RMM["credentials"]})
    assert r.status_code == 200, r.text
    assert r.json()["webhook_secret_set"] is True
    assert post(hook, rmm_id, *signed()).status_code == 200


def test_secret_endpoint_permissions_format_and_no_leak(admin, login, rmm_id, owner):
    url = f"/api/v1/integrations/{rmm_id}/rmm-webhook-secret"
    assert login("tech").post(url, json={"secret": SECRET_B}).status_code == 403
    for bad in ("nope", "whsec_" + base64.b64encode(b"x" * 10).decode(), "whsec_###"):
        r = admin.post(url, json={"secret": bad})
        assert r.status_code == 422, bad
        assert bad not in r.text
    assert (
        admin.post(
            "/api/v1/integrations/999999/rmm-webhook-secret", json={"secret": SECRET}
        ).status_code
        == 404
    )
    hudu = admin.post(
        "/api/v1/integrations",
        json={
            "kind": "hudu",
            "name": "Hudu",
            "base_url": "https://hudu.example.com",
            "credentials": {"api_key": "k"},
        },
    ).json()
    r = admin.post(f"/api/v1/integrations/{hudu['id']}/rmm-webhook-secret", json={"secret": SECRET})
    assert r.status_code == 409
    r = admin.post(url, json={"secret": SECRET_B})
    assert (r.status_code, r.content) == (204, b"")
    views = admin.get("/api/v1/integrations")
    view = next(v for v in views.json() if v["id"] == rmm_id)
    assert view["webhook_secret_set"] is True
    assert view["webhook_path"] == f"/api/v1/rmm/webhooks/{rmm_id}"
    assert next(v for v in views.json() if v["id"] == hudu["id"])["webhook_secret_set"] is None
    audit = str(owner.execute(text("SELECT * FROM audit_log")).all())
    assert "integration.rmm_webhook_secret_set" in audit
    for secret in (SECRET, SECRET_B):
        key = secret.removeprefix("whsec_")
        assert key not in views.text
        assert key not in audit


# ---- live events (NOTIFY) ----

CLIENT, DEVICE = str(uuid.uuid4()), str(uuid.uuid4())


@pytest.fixture
def linked_org(admin, make_org) -> int:
    org_id = make_org()["id"]
    r = admin.patch(f"/api/v1/organizations/{org_id}", json={"rmm_client_id": CLIENT})
    assert r.status_code == 200, r.text
    return org_id


@pytest.fixture
def published(owner):
    """Returns the payloads notified so far; a marker sent last proves nothing else is coming."""
    conninfo = get_settings().database_url.replace("+psycopg", "")
    with psycopg.connect(conninfo, autocommit=True) as c:
        c.execute(f"LISTEN {live.CHANNEL}")

        def read() -> list[dict]:
            owner.execute(text("SELECT pg_notify(:c, 'end')"), {"c": live.CHANNEL})
            out = []
            for n in c.notifies(timeout=5):
                if n.payload == "end":
                    return out
                out.append(json.loads(n.payload))
            raise AssertionError("no notification arrived")

        yield read


def test_device_and_run_events_are_published_once(hook, rmm_id, linked_org, published):
    types = ("device.offline", "action_run.updated", "action_run.finished")
    for type_ in types:
        for _ in range(2):  # the second delivery is a duplicate
            r = post(hook, rmm_id, *signed(msg_id=type_, body=event(type_, type_, DEVICE, CLIENT)))
            assert r.status_code == 200, r.text
    assert published() == [
        {"type": t, "kind": t.split(".")[0], "id": DEVICE, "org_id": linked_org} for t in types
    ]


@pytest.mark.parametrize(
    ("type_", "id_", "client_id"),
    [
        ("device.offline", DEVICE, str(uuid.uuid4())),  # linked to no organization
        ("device.offline", DEVICE, None),
        ("device.offline", DEVICE, "nope"),
        ("device.offline", None, CLIENT),
        ("device.offline", "d1", CLIENT),
        ("device.offline", {"a": 1}, CLIENT),
        ("device." + "x" * 9000, DEVICE, CLIENT),  # over the NOTIFY payload limit
        ("client.offboarded", DEVICE, CLIENT),
    ],
)
def test_unusable_events_publish_nothing(
    hook, rmm_id, linked_org, published, type_, id_, client_id
):
    r = post(hook, rmm_id, *signed(body=event("evt_1", type_, id_, client_id)))
    assert (r.status_code, r.json()) == (200, {"status": "ignored"})
    assert published() == []


def test_a_rolled_back_delivery_publishes_nothing(hook, rmm_id, linked_org, published, monkeypatch):
    body = event("evt_1", "device.offline", DEVICE, CLIENT)
    publish = live.publish

    def publish_then_fail(*args):
        publish(*args)
        raise VendorError("down")

    monkeypatch.setattr(live, "publish", publish_then_fail)
    assert post(hook, rmm_id, *signed(body=body)).status_code == 503
    assert published() == []
    monkeypatch.setattr(live, "publish", publish)
    assert post(hook, rmm_id, *signed(body=body)).status_code == 200  # the RMM's retry
    assert len(published()) == 1
