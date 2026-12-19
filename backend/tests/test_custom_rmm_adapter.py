"""RmmClient against httpx.MockTransport: Entra app token, health check, extra CA."""

import json
import ssl

import httpx
import pytest

from app.config import get_settings
from app.integrations import custom_rmm
from app.integrations.base import VendorError
from app.integrations.custom_rmm import RmmClient

LOGIN = "login.microsoftonline.com"


def client(handler):
    return RmmClient(
        "https://rmm.example:8443/",
        "tenant-guid",
        "client-guid",
        "s3cret",
        "api://custom-rmm/",
        transport=httpx.MockTransport(handler),
    )


def rmm(calls, devices=(200,), health=200, token_status=200):
    devices = list(devices)

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if req.url.host == LOGIN:
            if token_status != 200:
                return httpx.Response(token_status, text="bad secret s3cret")
            return httpx.Response(
                200, json={"access_token": f"tok{len(calls)}", "expires_in": 3600}
            )
        if req.url.path == "/healthz":
            return httpx.Response(health)
        return httpx.Response(devices.pop(0) if len(devices) > 1 else devices[0], json=[])

    return handler


def test_token_request_shape_and_secret_scope():
    calls = []
    client(rmm(calls)).test_connection()
    token = next(c for c in calls if c.url.host == LOGIN)
    assert str(token.url) == f"https://{LOGIN}/tenant-guid/oauth2/v2.0/token"
    body = token.content.decode()
    assert (
        "grant_type=client_credentials" in body
        and "scope=api%3A%2F%2Fcustom-rmm%2F.default" in body
    )
    assert all("s3cret" not in c.content.decode() for c in calls if c.url.host != LOGIN)
    assert all(c.headers.get("authorization") is None for c in calls if c.url.path == "/healthz")


def test_token_is_cached_across_calls():
    calls = []
    c = client(rmm(calls))
    c.test_connection()
    c.test_connection()
    assert sum(1 for r in calls if r.url.host == LOGIN) == 1


def test_401_refreshes_the_token_once_and_retries():
    calls = []
    client(rmm(calls, devices=(401, 200))).test_connection()
    assert sum(1 for r in calls if r.url.host == LOGIN) == 2


def test_persistent_401_is_the_role_message():
    with pytest.raises(VendorError, match="RMM.Integration role"):
        client(rmm([], devices=(401,))).test_connection()


def test_403_is_the_role_message():
    with pytest.raises(VendorError, match="RMM.Integration role"):
        client(rmm([], devices=(403,))).test_connection()


def test_other_status_is_reported():
    with pytest.raises(VendorError, match="HTTP 500"):
        client(rmm([], devices=(500,))).test_connection()


def test_health_failure_message():
    with pytest.raises(VendorError, match=r"RMM health check failed: HTTP 503"):
        client(rmm([], health=503)).test_connection()


def test_bad_secret_does_not_echo_the_response_body():
    with pytest.raises(VendorError) as exc:
        client(rmm([], token_status=400)).test_connection()
    assert "HTTP 400" in str(exc.value) and "s3cret" not in str(exc.value)


def test_sync_is_not_available_yet():
    c = client(rmm([]))
    with pytest.raises(VendorError, match="not available yet"):
        c.list_clients()
    with pytest.raises(VendorError, match="not available yet"):
        c.list_assets("1")


@pytest.mark.parametrize("content", [None, ""])
def test_extra_ca_ignored_when_missing_or_empty(tmp_path, monkeypatch, content):
    path = tmp_path / "ca.pem"
    if content is not None:
        path.write_text(content)
    monkeypatch.setenv("RMM_CA_FILE", str(path))
    get_settings.cache_clear()
    loaded = []
    monkeypatch.setattr(
        ssl.SSLContext, "load_verify_locations", lambda self, *a, **k: loaded.append(a)
    )
    try:
        custom_rmm._rmm_verify()
    finally:
        get_settings.cache_clear()
    assert loaded == []


def test_extra_ca_loaded_when_present(tmp_path, monkeypatch):
    path = tmp_path / "ca.pem"
    path.write_text("-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----\n")
    monkeypatch.setenv("RMM_CA_FILE", str(path))
    get_settings.cache_clear()
    loaded = []
    monkeypatch.setattr(
        ssl.SSLContext, "load_verify_locations", lambda self, *a, **k: loaded.append(a)
    )
    try:
        custom_rmm._rmm_verify()
    finally:
        get_settings.cache_clear()
    assert loaded == [(str(path),)]


def write_handler(calls, status=200, statuses=None):
    statuses = list(statuses or [status])

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if req.url.host == LOGIN:
            return httpx.Response(
                200, json={"access_token": f"tok{len(calls)}", "expires_in": 3600}
            )
        code = statuses.pop(0) if len(statuses) > 1 else statuses[0]
        return httpx.Response(code, json={"id": "abc"}, text="oops s3cret" if code >= 400 else None)

    return handler


def api(calls):
    return [c for c in calls if c.url.host != LOGIN]


def test_put_client_body_and_path():
    calls = []
    out = client(write_handler(calls)).put_client(7, "Acme")
    req = api(calls)[0]
    assert out == {"id": "abc"}
    assert (req.method, req.url.path) == ("PUT", "/api/v1/integration/clients/7")
    assert json.loads(req.content) == {"name": "Acme", "status": "active"}
    assert req.headers["authorization"].startswith("Bearer tok")


def test_put_site_offboard_and_technician_shapes():
    calls = []
    c = client(write_handler(calls))
    c.put_site(7, 9, "HQ")
    c.offboard_client(7)
    c.put_technician_clients("a b/c", "Tech", [7, 8])
    site, off, tech = api(calls)
    assert (site.method, site.url.path) == ("PUT", "/api/v1/integration/clients/7/sites/9")
    assert json.loads(site.content) == {"name": "HQ"}
    assert (off.method, off.url.path, off.content) == (
        "POST",
        "/api/v1/integration/clients/7/offboard",
        b"",
    )
    assert tech.method == "PUT" and tech.url.raw_path == (
        b"/api/v1/integration/technicians/a%20b%2Fc/clients"
    )
    assert json.loads(tech.content) == {"display_name": "Tech", "psa_company_ids": [7, 8]}


def test_write_401_refreshes_once_and_retries():
    calls = []
    client(write_handler(calls, statuses=[401, 200])).put_client(1, "A")
    assert sum(1 for r in calls if r.url.host == LOGIN) == 2


def test_write_error_has_status_but_no_secret():
    with pytest.raises(VendorError) as exc:
        client(write_handler([], status=422)).put_site(1, 2, "HQ")
    assert "HTTP 422" in str(exc.value) and "s3cret" not in str(exc.value)
    assert exc.value.status == 422
