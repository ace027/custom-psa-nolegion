"""The custom RMM (read-only). Signs in with an Entra app-only token (client credentials).

Tokens and secrets never appear in error text.
"""

import logging
import os
import ssl
import time
from collections.abc import Iterator
from datetime import datetime
from urllib.parse import quote

import httpx

from app import software_rules
from app.config import get_settings
from app.integrations.base import RemoteAsset, RemoteClient, VendorError

log = logging.getLogger("psa.sync")
LOGIN_URL = "https://login.microsoftonline.com"
PAGE_SIZE = 200
MAX_DEVICE_PAGES = 100
MAX_RESPONSE = 50 * 1024 * 1024  # a proxied answer (shell recordings are the largest)


def _rmm_verify() -> ssl.SSLContext:
    """System CAs plus the optional extra CA, only when that path is a non-empty file."""
    ctx = ssl.create_default_context()
    path = get_settings().rmm_ca_file
    if path and os.path.isfile(path) and os.path.getsize(path) > 0:
        ctx.load_verify_locations(path)
    return ctx


class RmmHttpError(VendorError):
    """A non-2xx answer from the RMM; the message carries the status only."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class RmmResponseTooLarge(VendorError):
    """A proxied RMM answer over MAX_RESPONSE; reading stopped at the cap."""


class RmmClient:
    def __init__(
        self,
        base_url: str,
        tenant_id: str,
        client_id: str,
        client_secret: str,
        app_id_uri: str,
        transport: httpx.BaseTransport | None = None,
        organizations: list[tuple[str, str]] | None = None,
    ) -> None:
        self._organizations = organizations or []
        self.base = base_url.rstrip("/")
        self._tenant = tenant_id
        self._id = client_id
        self._secret = client_secret
        self._scope = app_id_uri.rstrip("/") + "/.default"
        # Entra always verifies with the default trust store; only the RMM gets the extra CA.
        self._login = httpx.Client(timeout=30, transport=transport)
        self._http = httpx.Client(
            timeout=30, transport=transport, verify=_rmm_verify() if transport is None else True
        )
        self._token: str | None = None
        self._expires = 0.0

    def _auth(self) -> str:
        if self._token and time.monotonic() < self._expires:
            return self._token
        try:
            r = self._login.post(
                f"{LOGIN_URL}/{self._tenant}/oauth2/v2.0/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": self._id,
                    "client_secret": self._secret,
                    "scope": self._scope,
                },
            )
        except httpx.HTTPError as exc:
            raise VendorError(f"Entra sign-in failed: {type(exc).__name__}") from exc
        if r.status_code != 200:
            raise VendorError(f"Entra sign-in failed (HTTP {r.status_code})")
        try:
            body = r.json()
            token, ttl = body["access_token"], int(body.get("expires_in", 3600))
        except (ValueError, KeyError, TypeError) as exc:
            raise VendorError("Entra sign-in returned no token") from exc
        self._token = token
        self._expires = time.monotonic() + max(ttl - 60, 0)
        return token

    def _get(self, path: str, params: dict | None = None, auth: bool = True) -> httpx.Response:
        return self._request("GET", path, params=params, auth=auth)

    def _request(
        self,
        method: str,
        path: str,
        params: dict | None = None,
        auth: bool = True,
        body: dict | None = None,
    ) -> httpx.Response:
        for attempt in (1, 2):
            headers = {"Authorization": f"Bearer {self._auth()}"} if auth else {}
            try:
                r = self._http.request(
                    method, f"{self.base}{path}", params=params, headers=headers, json=body
                )
            except httpx.HTTPError as exc:
                raise VendorError(f"RMM request failed: {type(exc).__name__}") from exc
            if r.status_code == 401 and auth and attempt == 1:
                self._token = None  # expired or revoked: one refresh, then retry
                continue
            return r
        raise AssertionError("unreachable")

    def request_as_user(
        self,
        token: str,
        method: str,
        path: str,
        params: list[tuple[str, str]],
        body: bytes | None,
        *,
        content_type: str = "application/json",
    ) -> httpx.Response:
        """One call to the RMM with a technician's delegated token (never the app token).
        Same base URL and CA as the app calls; 15 s timeout; never retries (httpx errors
        propagate). The answer is streamed and capped at MAX_RESPONSE (RmmResponseTooLarge)."""
        headers = {"Authorization": f"Bearer {token}"}
        if body:
            headers["Content-Type"] = content_type
        with self._http.stream(
            method, f"{self.base}{path}", params=params, content=body, headers=headers, timeout=15
        ) as r:
            data = bytearray()
            for chunk in r.iter_bytes():  # decoded, so the cap also bounds a compressed answer
                data += chunk
                if len(data) > MAX_RESPONSE:
                    raise RmmResponseTooLarge("RMM answer over the size cap")
        # content-encoding is dropped: the bytes are already decoded
        kept = {k: v for k, v in r.headers.items() if k.lower() == "content-type"}
        return httpx.Response(r.status_code, headers=kept, content=bytes(data), request=r.request)

    def test_connection(self) -> None:
        r = self._get("/healthz", auth=False)
        if r.status_code != 200:
            raise VendorError(f"RMM health check failed: HTTP {r.status_code}")
        r = self._get("/api/v1/devices", {"limit": 1})
        if r.status_code in (401, 403):
            raise VendorError(
                "The RMM rejected the app token; check the app has the RMM.Integration role"
            )
        if not 200 <= r.status_code < 300:
            raise VendorError(f"RMM returned HTTP {r.status_code} for /api/v1/devices")

    def _write(self, method: str, path: str, body: dict | None = None) -> dict:
        r = self._request(method, path, body=body)
        if not 200 <= r.status_code < 300:
            raise RmmHttpError(
                r.status_code, f"RMM returned HTTP {r.status_code} for {method} {path}"
            )
        try:
            data = r.json()
        except ValueError:
            return {}
        return data if isinstance(data, dict) else {}

    def put_client(self, psa_company_id: int, name: str, status: str = "active") -> dict:
        return self._write(
            "PUT",
            f"/api/v1/integration/clients/{psa_company_id}",
            {"name": name, "status": status},
        )

    def put_site(self, psa_company_id: int, psa_site_id: int, name: str) -> dict:
        return self._write(
            "PUT",
            f"/api/v1/integration/clients/{psa_company_id}/sites/{psa_site_id}",
            {"name": name},
        )

    def offboard_client(self, psa_company_id: int) -> dict:
        return self._write("POST", f"/api/v1/integration/clients/{psa_company_id}/offboard")

    def put_technician_clients(
        self, tech_id: str, display_name: str, psa_company_ids: list[int]
    ) -> dict:
        return self._write(
            "PUT",
            f"/api/v1/integration/technicians/{quote(tech_id, safe='')}/clients",
            # The RMM takes company ids as strings (Vec<String>); numbers get a 422.
            {"display_name": display_name, "psa_company_ids": [str(i) for i in psa_company_ids]},
        )

    def get_device(self, device_id: str) -> dict | None:
        """One device, or None when the RMM no longer knows it."""
        path = f"/api/v1/devices/{quote(device_id, safe='')}"
        r = self._get(path)
        if r.status_code == 404:
            return None
        if r.status_code != 200:
            raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for {path}")
        try:
            body = r.json()
        except ValueError as exc:
            raise VendorError("RMM returned an unreadable device") from exc
        if not isinstance(body, dict):
            raise VendorError("RMM returned an unreadable device")
        return body

    def get_action_run(self, cmd_id: str) -> dict | None:
        """One action run read with the app token, or None when the RMM does not know it."""
        path = f"/api/v1/action-runs/{quote(cmd_id, safe='')}"
        r = self._get(path)
        if r.status_code == 404:
            return None
        if r.status_code != 200:
            raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for {path}")
        try:
            body = r.json()
        except ValueError as exc:
            raise VendorError("RMM returned an unreadable action run") from exc
        if not isinstance(body, dict):
            raise VendorError("RMM returned an unreadable action run")
        return body

    def get_patch_run(self, run_id: str) -> dict | None:
        """One installation of updates ({"run", "updates"}), or None when the RMM does not know
        it."""
        path = f"/api/v1/patch-runs/{quote(run_id, safe='')}"
        r = self._get(path)
        if r.status_code == 404:
            return None
        if r.status_code != 200:
            raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for {path}")
        try:
            body = r.json()
        except ValueError as exc:
            raise VendorError("RMM returned an unreadable patch run") from exc
        if not isinstance(body, dict) or not isinstance(body.get("run"), dict):
            raise VendorError("RMM returned an unreadable patch run")
        return body

    def catalog_item(self, content_id: str) -> dict | None:
        """A catalog action, or None when the RMM no longer lists it."""
        r = self._get("/api/v1/catalog")
        if r.status_code != 200:
            raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for catalog")
        try:
            items = r.json()
        except ValueError as exc:
            raise VendorError("RMM returned an unreadable catalog") from exc
        for item in items if isinstance(items, list) else []:
            if isinstance(item, dict) and item.get("content_id") == content_id:
                return item
        return None

    def list_clients(self) -> list[RemoteClient]:
        """The PSA's linked organizations as (rmm_client_id, name); no RMM call is made."""
        return [RemoteClient(external_id=str(i), name=n) for i, n in self._organizations]

    def list_assets(self, client_external_id: str) -> list[RemoteAsset]:
        """The plain device list, then the rejected, merged and archived devices it hides."""
        live = self._list_devices(client_external_id, None)
        for key, fetch in (
            ("security", lambda c: self._per_device(c, "/api/v1/security-status", _security)),
            ("patches", lambda c: self._per_device(c, "/api/v1/patch-status", _patches)),
            ("software", self._software),
        ):
            try:
                found = fetch(client_external_id)
            except VendorError as exc:  # never costs the client its device sync
                log.warning("RMM %s not read, the last answer is kept: %s", key, exc)
                continue
            for ra in live:
                ra.extra[key] = found.get(ra.external_id)
        return live + [
            ra
            for status in ("rejected", "merged", "archived")
            for ra in self._list_devices(client_external_id, status)
        ]

    def _per_device(self, client_external_id: str, path: str, read) -> dict[str, dict | None]:
        """One client's answers by device id; empty when this RMM is too old to have the route."""
        params = {"client_id": client_external_id}
        try:
            return {
                str(i["device_id"]): read(i)
                for i in self._items(path, params, "device status")
                if isinstance(i, dict) and i.get("device_id")
            }
        except RmmHttpError as exc:
            if exc.status == 404:
                return {}
            raise

    def _software(self, client_external_id: str) -> dict[str, dict | None]:
        """What our own rules say about each device's programs. The program lists themselves are not
        kept. Both answers are needed: only the status tells an empty list from a missing one."""
        states = self._per_device(client_external_id, "/api/v1/software-status", dict)
        if not states:
            return {}
        rules, _ = software_rules.active()
        programs: dict[str, list[software_rules.Program]] = {}
        path, params = "/api/v1/software", {"client_id": client_external_id}
        try:
            for item in self._items(path, params, "software"):
                program = software_rules.Program(
                    name=item["name"], version=item["version"], publisher=item["publisher"]
                )
                for device in item["device_ids"]:
                    programs.setdefault(str(device), []).append(program)
        except (KeyError, TypeError, ValueError) as exc:
            raise VendorError("RMM returned an unreadable software list") from exc
        except RmmHttpError as exc:
            if exc.status == 404:
                return {}
            raise
        out: dict[str, dict | None] = {}
        for device, state in states.items():
            if not state.get("checked_at"):
                out[device] = None
                continue
            found = programs.get(device, [])
            out[device] = {
                "checked_at": state["checked_at"],
                "error": state.get("error"),
                # A count that differs means that the list changed between the two answers.
                "incomplete": state.get("incomplete") is not False
                or state.get("programs") != len(found),
                "rules": software_rules.version(),
                **software_rules.check(rules, found).model_dump(mode="json"),
            }
        return out

    def _list_devices(self, client_external_id: str, status: str | None) -> list[RemoteAsset]:
        params = {"client_id": client_external_id}
        if status:
            params["status"] = status
        try:
            items = list(self._items("/api/v1/devices", params, "device"))
        except RmmHttpError as exc:
            if exc.status == 400 and status:  # an older RMM that does not know the status
                return []
            raise
        return [ra for i in items if (ra := _device(i)) is not None]

    def _items(self, path: str, params: dict, what: str) -> Iterator[object]:
        """Every item of a paged list."""
        cursor: str | None = None
        for _ in range(MAX_DEVICE_PAGES):
            page = {**params, "limit": PAGE_SIZE, **({"cursor": cursor} if cursor else {})}
            r = self._get(path, page)
            if r.status_code != 200:
                raise RmmHttpError(r.status_code, f"RMM returned HTTP {r.status_code} for {path}")
            try:
                body = r.json()
            except ValueError as exc:
                raise VendorError(f"RMM returned an unreadable {what} list") from exc
            if not isinstance(body, dict):
                raise VendorError(f"RMM returned an unreadable {what} list")
            yield from body.get("items") or []
            cursor = body.get("next_cursor")
            if not cursor:
                return
        raise VendorError(f"too many {what} pages")


def _security(item: dict) -> dict | None:
    """The settings the agent read, as sent; None when it never sent any."""
    if not isinstance(item.get("checks"), dict):
        return None
    return {"checked_at": item.get("checked_at"), "checks": item["checks"]}


def _patches(item: dict) -> dict | None:
    """Missing Windows security updates; None when no scan ever worked, so 0 is never a guess."""
    if not item.get("windows_scanned_at"):
        return None
    return {
        "scanned_at": item["windows_scanned_at"],
        **{
            k: item.get(k)
            for k in ("missing_security", "oldest_security_released_at", "restart_required")
        },
    }


def _when(value: object) -> datetime | None:
    try:
        return datetime.fromisoformat(value) if isinstance(value, str) else None
    except ValueError:
        return None


def _device(item: object) -> RemoteAsset | None:
    """One RMM device as a RemoteAsset; None when it lacks an id or hostname."""
    if not isinstance(item, dict) or not item.get("id") or not item.get("hostname"):
        return None
    agent = item.get("agent")
    seen = (
        _when(agent.get("last_seen")) if isinstance(agent, dict) else _when(item.get("updated_at"))
    )
    return RemoteAsset(
        external_id=str(item["id"]),
        name=str(item["hostname"]),
        kind="computer",
        last_seen=seen,
        extra={
            **{
                k: item.get(k)
                for k in (
                    "os_family",
                    "os_version",
                    "status",
                    "site_id",
                    "merged_into",
                    "offline_since",
                )
            },
            "agent_status": agent.get("status") if isinstance(agent, dict) else None,
            "agent_version": agent.get("version") if isinstance(agent, dict) else None,
        },
    )
