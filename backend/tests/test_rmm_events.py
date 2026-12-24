"""Live RMM events: LISTEN/NOTIFY fan-out, scoping, and the Server-Sent Events endpoint."""

import asyncio
import json
import socket
import threading
import time
from contextlib import asynccontextmanager, contextmanager

import httpx
import psycopg
import pytest
import uvicorn
from sqlalchemy import text

from app import db as dbmod
from app import live
from app.config import get_settings
from app.main import app
from app.routers import rmm_events
from app.scope import Scope
from tests.test_rmm_webhooks import (  # noqa: F401 - fixtures
    CLIENT,
    DEVICE,
    event,
    hook,
    linked_org,
    post,
    rmm_id,
    signed,
)

URL = "/api/v1/rmm/events"
WAIT = 5
RESYNC = {"type": "resync"}


async def get(sub) -> dict:
    return await asyncio.wait_for(sub.queue.get(), WAIT)


@asynccontextmanager
async def subscribed(hub, *scopes):
    """One subscriber per scope, returned once the listener is up (it announces a resync)."""
    subs = [hub.subscribe(n, scope) for n, scope in enumerate(scopes)]
    try:
        for sub in subs:
            assert await get(sub) == RESYNC
        yield subs
    finally:
        for sub in subs:
            hub.unsubscribe(sub)


def notify(owner, org_id=1, type_="device.updated", id_="x") -> dict:
    payload = {"type": type_, "kind": "device", "id": id_, "org_id": org_id}
    owner.execute(text("SELECT pg_notify('rmm_events', :p)"), {"p": json.dumps(payload)})
    return {k: payload[k] for k in ("type", "kind", "id")}


def listener_pids(owner) -> list[int]:
    return list(
        owner.scalars(
            text(
                "SELECT pid FROM pg_stat_activity "
                "WHERE query = 'LISTEN rmm_events' AND datname = current_database()"
            )
        )
    )


def until(condition):
    deadline = time.monotonic() + WAIT
    while not condition():
        assert time.monotonic() < deadline
        time.sleep(0.02)


# ---- hub ----


def test_signed_delivery_reaches_every_process_without_org_id(hook, rmm_id, linked_org):  # noqa: F811
    body = event("evt_1", "device.offline", DEVICE, CLIENT)

    async def run():
        one, two = live.Hub(), live.Hub()  # two API processes
        async with subscribed(one, Scope.all()) as (a,), subscribed(two, Scope.all()) as (b,):
            r = await asyncio.to_thread(post, hook, rmm_id, *signed(body=body))
            assert r.status_code == 200, r.text
            for sub in (a, b):
                assert await get(sub) == {
                    "type": "device.offline",
                    "kind": "device",
                    "id": DEVICE,
                }

    asyncio.run(run())


def test_other_organizations_events_are_not_delivered(owner):
    async def run():
        async with subscribed(live.Hub(), Scope.orgs(1), Scope.all()) as (narrow, staff):
            other, own = notify(owner, 2, id_="other"), notify(owner, 1, id_="own")
            assert [await get(staff), await get(staff)] == [other, own]
            assert await get(narrow) == own  # events arrive in order, so `other` was dropped
            assert narrow.queue.empty()

    asyncio.run(run())


def test_full_queue_is_replaced_by_resync_and_other_tabs_are_unaffected():
    slow, fast = live.Subscriber(1, Scope.all()), live.Subscriber(2, Scope.all())
    hub = live.Hub()
    hub.subscribers = {slow, fast}
    message = json.dumps({"type": "device.updated", "kind": "device", "id": "x", "org_id": 1})
    for _ in range(live.QUEUE_SIZE + 1):
        hub.dispatch(message)
        fast.queue.get_nowait()
    assert slow.queue.get_nowait() == RESYNC
    assert slow.queue.empty()
    hub.dispatch(message)
    assert slow.queue.get_nowait()["type"] == "device.updated"


def test_listener_reconnects_after_a_lost_connection_or_bad_payload(owner, monkeypatch):
    monkeypatch.setattr(live, "BACKOFF_SECONDS", 0.05)
    conninfo = get_settings().database_url.replace("+psycopg", "")
    until(lambda: not listener_pids(owner))  # an earlier test's connection may still be closing

    async def run():
        async with subscribed(live.Hub(), Scope.all()) as (sub,):
            (pid,) = listener_pids(owner)
            with psycopg.connect(conninfo, autocommit=True) as c:  # same role, so it may terminate
                assert c.execute("SELECT pg_terminate_backend(%s)", [pid]).fetchone() == (True,)
            assert await get(sub) == RESYNC
            assert notify(owner) == await get(sub)
            owner.execute(text("SELECT pg_notify('rmm_events', 'not json')"))
            assert await get(sub) == RESYNC
            assert notify(owner) == await get(sub)

    asyncio.run(run())


def test_listener_runs_only_while_a_stream_is_open(owner):
    until(lambda: not listener_pids(owner))  # an earlier test's connection may still be closing

    async def run():
        hub = live.Hub()
        async with subscribed(hub, Scope.all(), Scope.all()):
            assert len(listener_pids(owner)) == 1  # shared
        deadline = time.monotonic() + WAIT
        while listener_pids(owner):
            assert time.monotonic() < deadline
            await asyncio.sleep(0.02)
        async with subscribed(hub, Scope.all()) as (sub,):  # and starts again
            assert notify(owner) == await get(sub)

    asyncio.run(run())


# ---- stream body ----


def test_heartbeat_and_recheck_while_events_keep_flowing(admin, owner, monkeypatch):
    monkeypatch.setattr(rmm_events, "PING_SECONDS", 0.05)
    monkeypatch.setattr(rmm_events, "RECHECK_SECONDS", 0.3)
    token = admin.cookies[get_settings().session_cookie_name]
    sub = live.Subscriber(1, Scope.all())

    async def run():
        stream = rmm_events._messages(sub, token)
        assert await anext(stream) == ": connected\n\n"
        assert await asyncio.wait_for(anext(stream), WAIT) == ": ping\n\n"
        await asyncio.sleep(0.35)
        assert await asyncio.wait_for(anext(stream), WAIT) == ": ping\n\n"  # re-check passed
        owner.execute(text("DELETE FROM sessions"))
        async with asyncio.timeout(WAIT):
            while True:
                sub.put({"type": "device.updated", "kind": "device", "id": "x"})
                try:
                    chunk = await anext(stream)
                except StopAsyncIteration:
                    break
                assert chunk == 'data: {"type":"device.updated","kind":"device","id":"x"}\n\n'
                await asyncio.sleep(0.01)

    asyncio.run(run())


@pytest.mark.parametrize(
    "sql",
    [
        "UPDATE users SET role = 'billing'",
        "UPDATE users SET is_active = false",
        "UPDATE sessions SET expires_at = now() - interval '1 second'",
    ],
)
def test_recheck_refuses_lost_access(admin, owner, sql):
    token = admin.cookies[get_settings().session_cookie_name]
    assert rmm_events._still_allowed(token)
    owner.execute(text(sql))
    assert not rmm_events._still_allowed(token)


# ---- endpoint, over a real server ----


@contextmanager
def serve():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=port, timeout_graceful_shutdown=1)
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    until(lambda: server.started)
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(WAIT)
        assert not thread.is_alive(), "open streams blocked the shutdown"


def test_stream_end_to_end(admin, owner, monkeypatch):
    monkeypatch.setattr(live, "MAX_STREAMS_PER_USER", 2)
    cookies = dict(admin.cookies)
    with serve() as base, httpx.Client(base_url=base, cookies=cookies, timeout=WAIT) as client:
        with client.stream("GET", URL) as first, client.stream("GET", URL) as second:
            assert first.status_code == second.status_code == 200
            assert first.headers["content-type"].startswith("text/event-stream")
            assert first.headers["cache-control"] == "no-cache, no-transform"
            assert first.headers["x-accel-buffering"] == "no"
            lines = (line for line in first.iter_lines() if line)
            assert next(lines) == ": connected"
            assert next(lines) == 'data: {"type":"resync"}'
            sent = notify(owner)
            assert json.loads(next(lines).removeprefix("data: ")) == sent
            assert dbmod.get_engine().pool.checkedout() == 0  # an idle stream holds no session
            refused = client.get(URL)
            assert (refused.status_code, refused.json()) == (
                429,
                {"detail": "Too many open event streams"},
            )
        until(lambda: not live.hub.subscribers)  # a disconnect ends the stream and frees its slot
        with client.stream("GET", URL) as third:
            assert third.status_code == 200
            assert next(third.iter_lines()) == ": connected"


def test_server_shutdown_ends_open_streams(admin):
    with httpx.Client(cookies=dict(admin.cookies), timeout=WAIT) as client:
        with serve() as base:
            stream = client.send(client.build_request("GET", base + URL), stream=True)
            assert next(stream.iter_lines()) == ": connected"
        assert not live.hub.subscribers
        stream.close()


def test_ends_when_the_session_is_revoked(admin, owner, monkeypatch):
    monkeypatch.setattr(rmm_events, "RECHECK_SECONDS", 0.2)
    with serve() as base:
        with httpx.stream("GET", base + URL, cookies=dict(admin.cookies), timeout=WAIT) as r:
            lines = r.iter_lines()
            assert next(lines) == ": connected"
            owner.execute(text("DELETE FROM sessions"))
            list(lines)  # returns only when the server ends the response


def test_the_limit_is_20_streams_per_user():
    async def run():
        hub = live.Hub()
        subs = [hub.subscribe(1, Scope.all()) for _ in range(20)]
        with pytest.raises(live.TooManyStreams):
            hub.subscribe(1, Scope.all())
        subs.append(hub.subscribe(2, Scope.all()))  # another user is unaffected
        for sub in subs:
            hub.unsubscribe(sub)

    asyncio.run(run())
