"""A body over the limit is refused without being read to the end."""

import json

import anyio
import pytest
from fastapi import HTTPException, Request

from app import uploads
from app.main import app
from app.uploads import read_upload

MB = 1024 * 1024
HEADERS = [(b"x-requested-with", b"psa"), (b"content-type", b"application/json")]


class Sender:
    """A client that would send `total` MB in 1 MB pieces, without saying so up front."""

    def __init__(self, total):
        self.total, self.sent = total, 0

    async def __call__(self):
        self.sent += 1
        return {"type": "http.request", "body": b"x" * MB, "more_body": self.sent < self.total}


def call(path, sender, method="POST", headers=()):
    """Straight through the app, because the test client reads a whole body before sending it."""
    out = []

    async def send(message):
        out.append(message)

    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [*HEADERS, *headers],
        "client": ("127.0.0.1", 1),
        "server": ("testserver", 80),
        "scheme": "http",
    }
    anyio.run(app, scope, sender, send)
    body = b"".join(m.get("body", b"") for m in out[1:])
    return out[0]["status"], json.loads(body)


@pytest.mark.parametrize("headers,pieces", [((), 3), (((b"content-length", b"52428800"),), 0)])
def test_read_upload_stops_at_the_limit(headers, pieces):
    sender = Sender(50)
    request = Request({"type": "http", "headers": list(headers)}, sender)
    with pytest.raises(HTTPException) as refused:
        anyio.run(read_upload, request, 2 * MB, "Too big")
    assert (refused.value.status_code, refused.value.detail) == (413, "Too big")
    assert sender.sent == pieces


def test_every_route_has_a_limit_even_before_sign_in():
    sender = Sender(50)
    status, body = call("/api/v1/organizations", sender)
    assert (status, body["detail"]) == (413, "That request is too large")
    assert sender.sent == uploads.max_body() // MB + 1
    sender = Sender(50)
    declared = ((b"content-length", str(50 * MB).encode()),)
    assert call("/api/v1/organizations", sender, headers=declared)[0] == 413
    assert sender.sent == 0


def test_the_limit_leaves_room_for_the_largest_portal_attachment(monkeypatch):
    assert uploads.max_body() == uploads.MAX_BODY
    monkeypatch.setattr("app.portal_files.max_body_bytes", lambda: 40 * MB)
    assert uploads.max_body() == 40 * MB
