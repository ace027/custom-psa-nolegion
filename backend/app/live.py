"""Live events for open browser tabs: Postgres NOTIFY in, one queue per open stream out.

`publish` runs in the writer's transaction, so an event leaves only on commit and reaches every API
process. Each process holds one LISTEN connection, and only while at least one stream is open.
"""

import asyncio
import json
import logging
from dataclasses import dataclass, field

import psycopg
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.scope import Scope

log = logging.getLogger("psa.live")

CHANNEL = "rmm_events"
RESYNC = {"type": "resync"}  # events may have been missed: refetch everything
QUEUE_SIZE = 200
MAX_STREAMS_PER_USER = 20  # per process
BACKOFF_SECONDS = 1.0
BACKOFF_MAX_SECONDS = 30.0


class TooManyStreams(Exception):
    """The user already has MAX_STREAMS_PER_USER open streams in this process."""


def publish(db: Session, type_: str, kind: str, id_: str, org_id: int) -> None:
    payload = json.dumps({"type": type_, "kind": kind, "id": id_, "org_id": org_id})
    db.execute(text("SELECT pg_notify(:c, :p)"), {"c": CHANNEL, "p": payload})


@dataclass(eq=False)
class Subscriber:
    user_id: int
    scope: Scope
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(QUEUE_SIZE))

    def put(self, message: dict) -> None:
        """Never blocks: a tab too slow to read its queue loses it and is told to resync."""
        try:
            self.queue.put_nowait(message)
        except asyncio.QueueFull:
            while not self.queue.empty():
                self.queue.get_nowait()
            self.queue.put_nowait(RESYNC)


class Hub:
    """Used from the event loop only, so it needs no lock."""

    def __init__(self) -> None:
        self.subscribers: set[Subscriber] = set()
        self._listener: asyncio.Task | None = None

    def subscribe(self, user_id: int, scope: Scope) -> Subscriber:
        if sum(s.user_id == user_id for s in self.subscribers) >= MAX_STREAMS_PER_USER:
            raise TooManyStreams
        sub = Subscriber(user_id, scope)
        self.subscribers.add(sub)
        if self._listener is None:
            self._listener = asyncio.create_task(self._listen())
        return sub

    def unsubscribe(self, sub: Subscriber) -> None:
        self.subscribers.discard(sub)
        if not self.subscribers and self._listener is not None:
            self._listener.cancel()
            self._listener = None

    def dispatch(self, payload: str) -> None:
        event = json.loads(payload)
        org_id = event.pop("org_id")
        for sub in self.subscribers:
            if sub.scope.allows(org_id):
                sub.put(event)

    async def _listen(self) -> None:
        conninfo = get_settings().database_url.replace("+psycopg", "", 1)
        delay = BACKOFF_SECONDS
        while True:
            try:
                # Keepalives notice a silently dropped connection; this one is idle by nature.
                async with await psycopg.AsyncConnection.connect(
                    conninfo,
                    autocommit=True,
                    connect_timeout=10,
                    keepalives_idle=30,
                    keepalives_interval=10,
                    keepalives_count=3,
                ) as conn:
                    await conn.execute(f"LISTEN {CHANNEL}")
                    delay = BACKOFF_SECONDS
                    # Also on the first connection: a tab may have loaded its data before LISTEN.
                    for sub in self.subscribers:
                        sub.put(RESYNC)
                    async for notify in conn.notifies():
                        self.dispatch(notify.payload)
            except Exception as exc:  # noqa: BLE001 - the listener must outlive any one failure
                log.warning("live event listener failed (%s); retrying", type(exc).__name__)
            await asyncio.sleep(delay)
            delay = min(delay * 2, BACKOFF_MAX_SECONDS)


hub = Hub()
