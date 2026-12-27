"""RmmClient against httpx.MockTransport: Entra app token, health check, extra CA."""

import json
import ssl

import httpx
import pytest

from app import software_rules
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


def device_handler(calls, pages, statuses=None):
    """Serves device pages in order; the last page repeats (for the cursor loop guard)."""
    pages, statuses = list(pages), list(statuses or [200])

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if req.url.host == LOGIN:
            return httpx.Response(
                200, json={"access_token": f"tok{len(calls)}", "expires_in": 3600}
            )
        if "status" in req.url.params:  # the merged and archived listings
            return httpx.Response(200, json={"items": []})
        if req.url.path != "/api/v1/devices":  # an RMM without the security and patch routes
            return httpx.Response(404)
        code = statuses.pop(0) if len(statuses) > 1 else statuses[0]
        return httpx.Response(code, json=pages.pop(0) if len(pages) > 1 else pages[0])

    return handler


def test_list_clients_makes_no_http_call():
    calls = []
    c = RmmClient(
        "https://rmm.example:8443",
        "t",
        "c",
        "s3cret",
        "api://x",
        transport=httpx.MockTransport(device_handler(calls, [{}])),
        organizations=[("uuid-1", "Acme")],
    )
    assert [(x.external_id, x.name) for x in c.list_clients()] == [("uuid-1", "Acme")]
    assert calls == []
    assert client(device_handler(calls, [{}])).list_clients() == []


def test_list_assets_paginates_and_maps_devices():
    calls = []
    page1 = {
        "items": [
            {
                "id": "d1",
                "hostname": "PC-1",
                "os_family": "windows",
                "os_version": "11",
                "status": "online",
                "site_id": "s1",
                "merged_into": None,
                "offline_since": "2026-01-02T03:05:00Z",
                "agent": {
                    "last_seen": "2026-01-02T03:04:05Z",
                    "status": "revoked",
                    "version": "1.4.0",
                },
                "updated_at": "2025-01-01T00:00:00Z",
            },
            {"id": "d2", "hostname": "PC-2", "agent": None, "updated_at": "2025-01-01T00:00:00Z"},
            {"id": "d3"},  # malformed: no hostname
            {"hostname": "PC-4"},  # malformed: no id
        ],
        "next_cursor": "abc",
    }
    page2 = {"items": [{"id": "d5", "hostname": "PC-5"}], "next_cursor": None}
    got = client(device_handler(calls, [page1, page2])).list_assets("guid-1")
    assert [a.external_id for a in got] == ["d1", "d2", "d5"]
    d1, d2, d5 = got
    assert (d1.name, d1.kind, d1.serial, d1.manufacturer) == ("PC-1", "computer", None, None)
    assert d1.last_seen.year == 2026 and d2.last_seen.year == 2025 and d5.last_seen is None
    assert d2.extra["agent_status"] is None
    assert d1.extra == {
        "os_family": "windows",
        "os_version": "11",
        "status": "online",
        "site_id": "s1",
        "merged_into": None,
        "offline_since": "2026-01-02T03:05:00Z",
        "agent_status": "revoked",
        "agent_version": "1.4.0",
        "security": None,
        "patches": None,
        "software": None,
    }
    reqs = api(calls)
    assert reqs[0].url.params["client_id"] == "guid-1" and reqs[0].url.params["limit"] == "200"
    assert "cursor" not in reqs[0].url.params and reqs[1].url.params["cursor"] == "abc"


def test_list_assets_refreshes_a_401_token():
    calls = []
    page = {"items": [{"id": "d1", "hostname": "PC-1"}], "next_cursor": None}
    got = client(device_handler(calls, [page], statuses=[401, 200])).list_assets("g")
    assert len(got) == 1 and sum(1 for r in calls if r.url.host == LOGIN) == 2


def test_list_assets_http_error_and_cursor_loop_guard():
    with pytest.raises(VendorError, match="HTTP 500"):
        client(device_handler([], [{}], statuses=[500])).list_assets("g")
    loop = {"items": [], "next_cursor": "same"}
    calls = []
    with pytest.raises(VendorError, match="too many device pages"):
        client(device_handler(calls, [loop])).list_assets("g")
    assert len(api(calls)) == custom_rmm.MAX_DEVICE_PAGES


def status_handler(calls, answers):
    """One device per listing; `answers` overrides the status code of a ?status= listing."""

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == LOGIN:
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        if req.url.path != "/api/v1/devices":
            return httpx.Response(404)
        calls.append(req)
        status = req.url.params.get("status")
        item = {"id": status or "live", "hostname": "PC-1", "status": status}
        return httpx.Response(answers.get(status, 200), json={"items": [item]})

    return handler


def test_list_assets_includes_the_hidden_devices_of_the_client():
    calls = []
    got = client(status_handler(calls, {})).list_assets("g")
    assert [a.external_id for a in got] == ["live", "rejected", "merged", "archived"]
    assert [r.url.params.get("status") for r in calls] == [None, "rejected", "merged", "archived"]
    assert all(r.url.params["client_id"] == "g" for r in calls)


def test_list_assets_treats_a_400_for_a_hidden_status_as_empty():
    got = client(status_handler([], {"rejected": 400, "merged": 400, "archived": 400})).list_assets(
        "g"
    )
    assert [a.external_id for a in got] == ["live"]


SECURITY, PATCHES = "/api/v1/security-status", "/api/v1/patch-status"
CHECKS = {"uac": {"value": True, "error": None}}


def answers(calls, by_path):
    """Two devices, and `by_path` as (status, body) for the routes read once per client."""

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == LOGIN:
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        calls.append(req)
        if req.url.path in by_path:
            code, body = by_path[req.url.path]
            return httpx.Response(code, json=body)
        hidden = "status" in req.url.params
        items = [] if hidden else [{"id": i, "hostname": f"PC-{i}"} for i in ("d1", "d2")]
        return httpx.Response(200, json={"items": items})

    return handler


def test_security_settings_and_missing_updates_are_read_once_per_client():
    calls = []
    scan = {"missing_security": 2, "restart_required": False, "oldest_security_released_at": None}
    by_path = {
        SECURITY: (
            200,
            {
                "items": [
                    {"device_id": "d1", "checked_at": "2026-12-01T00:00:00Z", "checks": CHECKS},
                    {"device_id": "d2", "checked_at": None, "checks": None},
                ]
            },
        ),
        PATCHES: (
            200,
            {
                "items": [
                    {"device_id": "d1", "windows_scanned_at": "2026-12-02T00:00:00Z", **scan},
                    # never scanned: its 0 must not be kept as a count
                    {"device_id": "d2", "windows_scanned_at": None, **scan, "missing_security": 0},
                ]
            },
        ),
    }
    d1, d2 = client(answers(calls, by_path)).list_assets("g")
    assert d1.extra["security"] == {"checked_at": "2026-12-01T00:00:00Z", "checks": CHECKS}
    assert d1.extra["patches"] == {"scanned_at": "2026-12-02T00:00:00Z", **scan}
    assert (d2.extra["security"], d2.extra["patches"]) == (None, None)
    assert d1.as_data()["security"]["checks"] == CHECKS
    for path in (SECURITY, PATCHES):
        asked = [r for r in calls if r.url.path == path]
        assert [r.url.params["client_id"] for r in asked] == ["g"]


@pytest.mark.parametrize("answer", [(403, {}), (500, {}), (200, ["not a page"])])
def test_a_failed_settings_call_leaves_the_key_out_and_keeps_the_devices(answer):
    got = client(answers([], {SECURITY: answer, PATCHES: (404, {})})).list_assets("g")
    assert [a.external_id for a in got] == ["d1", "d2"]
    assert "security" not in got[0].as_data() and got[0].as_data()["patches"] is None


SOFTWARE, STATUS = "/api/v1/software", "/api/v1/software-status"


@pytest.fixture
def zip_rule(monkeypatch):
    """One rule in use, for a made-up program."""
    rule = software_rules.Rule.model_validate(
        {
            "cve": "CVE-2026-0001",
            "source": "https://example.test/a",
            "programs": [{"name": "Zip*", "publisher": "Contoso"}],
            "affected": [{"fixed": "2.4"}],
            "tests": [{"package": "Contoso.Zip", "affected": "2.3", "fixed": "2.4"}],
        }
    )
    monkeypatch.setattr(software_rules, "active", lambda: ([rule], frozenset({rule.cve})))
    software_rules.version.cache_clear()
    yield
    software_rules.version.cache_clear()


def state(device, programs=0, **kw):
    base = {"checked_at": "2026-12-01T00:00:00Z", "error": None, "incomplete": False}
    return {"device_id": device, "programs": programs, **base, **kw}


def app(name, version, *devices, publisher="Contoso"):
    return {"name": name, "version": version, "publisher": publisher, "device_ids": list(devices)}


def software(states, items, status=200):
    by_path = {STATUS: (200, {"items": states}), SOFTWARE: (status, {"items": items})}
    return [
        a.extra.get("software", "left out") for a in client(answers([], by_path)).list_assets("g")
    ]


def test_programs_are_matched_and_only_the_result_is_kept(zip_rule):
    items = [app("Zip 2", "2.3", "d1"), app("Zip 2", None, "d2"), app("Other", "1", "d1", "d2")]
    d1, d2 = software([state("d1", 2), state("d2", 2)], items)
    found = {"cve": "CVE-2026-0001", "program": "Zip 2", "version": "2.3", "fixed": "2.4"}
    assert d1 == {
        "checked_at": "2026-12-01T00:00:00Z",
        "error": None,
        "incomplete": False,
        "rules": software_rules.version(),
        "affected": [found],
        "unclear": [],
    }
    assert d1["rules"]
    assert (d2["affected"], d2["unclear"]) == ([], [found | {"version": None, "fixed": None}])
    assert "Other" not in json.dumps([d1, d2])


def test_a_device_without_a_full_list_is_not_taken_for_a_clean_one(zip_rule):
    never, failed = software(
        [state("d1", None, checked_at=None, incomplete=None), state("d2", None, error="no access")],
        [],
    )
    assert never is None
    assert (failed["error"], failed["incomplete"]) == ("no access", True)
    cut, changed = software(
        [state("d1", 1, incomplete=True), state("d2", 5)], [app("A", "1", "d1")]
    )
    assert cut["incomplete"] and changed["incomplete"]


def test_both_software_answers_are_needed(zip_rule):
    states = [state("d1"), state("d2")]
    assert software(states, [], status=500) == ["left out"] * 2
    assert software(states, [{"name": "A"}]) == ["left out"] * 2
    assert software(states, [app("A", 7, "d1")]) == ["left out"] * 2
    assert software(states, [], status=404) == [None] * 2


def test_catalog_item_finds_the_action():
    items = [{"content_id": "c1", "title": "Restart spooler"}, {"content_id": "c2"}, "bad"]

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == LOGIN:
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        return httpx.Response(200 if req.url.path == "/api/v1/catalog" else 404, json=items)

    c = client(handler)
    assert [(c.catalog_item(i) or {}).get("title") for i in ("c1", "c2", "c3")] == [
        "Restart spooler",
        None,
        None,
    ]


@pytest.mark.parametrize("status, code", [(None, 400), ("merged", 500), ("archived", 403)])
def test_list_assets_still_fails_on_other_errors(status, code):
    with pytest.raises(VendorError, match=f"HTTP {code}"):
        client(status_handler([], {status: code})).list_assets("g")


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
    assert json.loads(tech.content) == {"display_name": "Tech", "psa_company_ids": ["7", "8"]}


def test_write_401_refreshes_once_and_retries():
    calls = []
    client(write_handler(calls, statuses=[401, 200])).put_client(1, "A")
    assert sum(1 for r in calls if r.url.host == LOGIN) == 2


def test_write_error_has_status_but_no_secret():
    with pytest.raises(VendorError) as exc:
        client(write_handler([], status=422)).put_site(1, 2, "HQ")
    assert "HTTP 422" in str(exc.value) and "s3cret" not in str(exc.value)
    assert exc.value.status == 422


def test_get_device_returns_the_device_or_none_on_404():
    answers = {
        "ok": (200, {"id": "d1", "offline_since": None}),
        "gone": (404, {}),
        "bad": (500, {}),
    }

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == LOGIN:
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        status, payload = answers[req.url.path.rsplit("/", 1)[1]]
        return httpx.Response(status, json=payload)

    c = client(handler)
    assert c.get_device("ok") == {"id": "d1", "offline_since": None}
    assert c.get_device("gone") is None
    with pytest.raises(custom_rmm.RmmHttpError) as exc:
        c.get_device("bad")
    assert exc.value.status == 500


def test_get_patch_run_returns_the_run_or_none_on_404():
    good = {"run": {"device_id": "d1"}, "updates": []}
    answers = {"ok": (200, good), "gone": (404, {}), "odd": (200, {"items": []}), "bad": (500, {})}

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == LOGIN:
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        assert req.url.path.startswith("/api/v1/patch-runs/")
        status, payload = answers[req.url.path.rsplit("/", 1)[1]]
        return httpx.Response(status, json=payload)

    c = client(handler)
    assert c.get_patch_run("ok") == good
    assert c.get_patch_run("gone") is None
    for bad in ("odd", "bad"):
        with pytest.raises(custom_rmm.VendorError):
            c.get_patch_run(bad)
