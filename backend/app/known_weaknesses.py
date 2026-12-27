"""A daily copy of the public list of weaknesses that attackers are known to use: the CISA Known
Exploited Vulnerabilities catalogue (public domain).

The file is always fetched whole, so the download says nothing about our clients. Its text is
written by others: it is data to store and show, nothing more. A failed or odd download leaves the
last copy in use."""

import json
import logging
import re
import time
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import KnownWeakness

log = logging.getLogger("psa.weaknesses")

MAX_AGE = timedelta(days=1)
STALE_AFTER = timedelta(days=3)  # downloads have failed for days, or are switched off
MAX_BYTES = 20 * 1024 * 1024  # ten times its size in December 2026
MAX_SECONDS = 120  # for the whole download: the worker does nothing else meanwhile
_CVE = re.compile(r"CVE-\d{4}-\d{4,11}")  # the column holds 20 characters


class BadList(Exception):
    """The download is not a list that can replace the copy we have."""


def fetched_at(db: Session) -> datetime | None:
    """When the copy in use was downloaded; None when there is none."""
    return db.scalar(select(func.max(KnownWeakness.fetched_at)))


def is_due(db: Session, now: datetime) -> bool:
    last = fetched_at(db)
    return last is None or now - last >= MAX_AGE


def download(url: str, client: httpx.Client) -> bytes:
    body = bytearray()
    deadline = time.monotonic() + MAX_SECONDS
    # Uncompressed and raw, so that every byte that arrives comes past the checks below.
    with client.stream("GET", url, headers={"Accept-Encoding": "identity"}) as r:
        if r.status_code != 200:
            raise BadList(f"the server answered {r.status_code}")
        for chunk in r.iter_raw():
            body += chunk
            if len(body) > MAX_BYTES:
                raise BadList("the file is too large")
            if time.monotonic() > deadline:
                raise BadList(f"the download took over {MAX_SECONDS} seconds")
    return bytes(body)


def _text(entry: dict, key: str) -> str:
    value = entry[key]
    if not isinstance(value, str) or not value.strip() or "\0" in value:
        raise ValueError(key)
    value.encode()  # half of a surrogate pair is valid JSON, but the database refuses it
    return value.strip()


def parse(body: bytes) -> list[dict]:
    """The entries of the catalogue. An entry that can't be read is left out and logged; a file
    without entries is refused."""
    try:
        entries = json.loads(body)["vulnerabilities"]
    except (ValueError, KeyError, TypeError) as exc:
        raise BadList("the file is not the expected JSON") from exc
    rows: dict[str, dict] = {}
    skipped = 0
    for e in entries if isinstance(entries, list) else []:
        try:
            cve = _text(e, "cveID")
            if not _CVE.fullmatch(cve):
                raise ValueError("cveID")
            rows[cve] = {
                "cve_id": cve,
                "vendor": _text(e, "vendorProject"),
                "product": _text(e, "product"),
                "name": _text(e, "vulnerabilityName"),
                "description": _text(e, "shortDescription"),
                "added_on": date.fromisoformat(_text(e, "dateAdded")),
                "ransomware": e.get("knownRansomwareCampaignUse") == "Known",
            }
        except (KeyError, TypeError, ValueError):
            skipped += 1
    if not rows:
        raise BadList("the file has no entries")
    if skipped:
        log.warning("%d entries of the public weakness list could not be read", skipped)
    return list(rows.values())


def replace(db: Session, rows: list[dict], now: datetime) -> int:
    """Make `rows` the copy in use. Entries that left the list are deleted; a list that lost half
    of its entries is more likely broken than true, so it is refused."""
    have = db.scalar(select(func.count()).select_from(KnownWeakness))
    if len(rows) * 2 < have:
        raise BadList(f"the file has {len(rows)} entries, the copy in use {have}")
    stmt = insert(KnownWeakness)
    columns = [c.name for c in KnownWeakness.__table__.columns if c.name != "cve_id"]
    db.execute(
        stmt.on_conflict_do_update(
            index_elements=["cve_id"], set_={c: stmt.excluded[c] for c in columns}
        ),
        [{**r, "fetched_at": now} for r in rows],
    )
    db.execute(delete(KnownWeakness).where(KnownWeakness.fetched_at != now))
    return len(rows)


def refresh(db: Session, url: str, now: datetime, client: httpx.Client | None = None) -> int | None:
    """Download the list if the copy is a day old. Returns how many entries it has, or None when
    it was not due. The caller commits."""
    if not is_due(db, now):
        return None
    db.rollback()  # no transaction stays open during the download
    with client or httpx.Client(timeout=30) as c:
        rows = parse(download(url, c))
    return replace(db, rows, now)
