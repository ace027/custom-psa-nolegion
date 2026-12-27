"""The daily copy of the public weakness list."""

import json
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select

from app import db as dbmod
from app import known_weaknesses as kw
from app import worker
from app.config import get_settings
from app.models import KnownWeakness

URL = "https://lists.test/kev.json"
NOW = datetime(2026, 12, 27, 7, tzinfo=UTC)


def entry(n: int = 1, **kw) -> dict:
    return {
        "cveID": f"CVE-2026-{n:04}",
        "vendorProject": "Contoso",
        "product": "Zip",
        "vulnerabilityName": "Contoso Zip Path Traversal Vulnerability",
        "dateAdded": "2026-12-01",
        "shortDescription": "Opens a file outside the folder.",
        "knownRansomwareCampaignUse": "Unknown",
        "aNewField": ["ignored"],
        **kw,
    }


def body(*entries: dict) -> bytes:
    return json.dumps({"title": "KEV", "vulnerabilities": list(entries)}).encode()


def serving(content: bytes, status: int = 200) -> httpx.Client:
    return httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(status, content=iter([content])))
    )


def refresh(content: bytes, now: datetime = NOW, status: int = 200) -> int | None:
    with dbmod.new_session() as db:
        n = kw.refresh(db, URL, now, serving(content, status))
        db.commit()
    return n


def stored() -> dict[str, KnownWeakness]:
    with dbmod.new_session() as db:
        return {w.cve_id: w for w in db.scalars(select(KnownWeakness))}


def test_the_list_is_copied_replaced_and_fetched_once_a_day():
    assert refresh(body(entry(1), entry(2, knownRansomwareCampaignUse="Known"))) == 2
    first = stored()
    assert first["CVE-2026-0001"].added_on == date(2026, 12, 1)
    assert [first[c].ransomware for c in sorted(first)] == [False, True]

    assert refresh(body(entry(3)), NOW + timedelta(hours=23)) is None
    assert stored().keys() == first.keys()

    later = NOW + timedelta(days=1)
    assert refresh(body(entry(2, product="Zip Pro"), entry(3)), later) == 2
    now = stored()
    assert sorted(now) == ["CVE-2026-0002", "CVE-2026-0003"]
    assert now["CVE-2026-0002"].product == "Zip Pro"
    with dbmod.new_session() as db:
        assert kw.fetched_at(db) == later


@pytest.mark.parametrize(
    ("content", "status"),
    [
        (body(entry(9)), 503),
        (b"<html>", 200),
        (b"[]", 200),
        (body(), 200),
        (b'{"vulnerabilities": {"a": 1}}', 200),
        (body(entry(1)), 200),  # one of three left: broken rather than true
    ],
)
def test_an_odd_download_leaves_the_last_copy(content, status):
    refresh(body(entry(1), entry(2), entry(3)))
    with pytest.raises(kw.BadList):
        refresh(content, NOW + timedelta(days=2), status)
    assert len(stored()) == 3


def test_a_huge_file_is_refused(monkeypatch):
    monkeypatch.setattr(kw, "MAX_BYTES", 100)
    with pytest.raises(kw.BadList, match="too large"):
        refresh(body(entry()))


def test_a_slow_download_is_given_up(monkeypatch):
    clock = iter(range(0, 1000, 50))
    monkeypatch.setattr(kw.time, "monotonic", lambda: next(clock))

    def drip():
        while True:  # each chunk is quick enough for the timeout of a single read
            yield b" "

    slow = httpx.MockTransport(lambda _: httpx.Response(200, content=drip()))
    with pytest.raises(kw.BadList, match="over 120 seconds"), httpx.Client(transport=slow) as c:
        kw.download(URL, c)


def test_an_id_that_just_fits_is_stored():
    cve = "CVE-2026-12345678901"
    assert refresh(body(entry(cveID=cve))) == 1
    assert list(stored()) == [cve]


@pytest.mark.parametrize(
    "bad",
    [
        {"cveID": "CVE-1; drop"},
        {"cveID": "CVE-2026-123456789012"},  # longer than the column
        {"product": "half a pair \ud800"},
        {"dateAdded": "soon"},
        {"product": None},
        {"shortDescription": "nul\0"},
    ],
)
def test_an_entry_that_cannot_be_read_is_left_out(bad):
    rows = kw.parse(body(entry(1), entry(2, **bad)) + b"\n")
    assert [r["cve_id"] for r in rows] == ["CVE-2026-0001"]


def test_the_worker_tries_hourly_and_never_raises(monkeypatch):
    calls = []

    def failing(db, url, now):
        calls.append(url)
        raise httpx.ConnectError("no network")

    monkeypatch.setattr(kw, "refresh", failing)
    monkeypatch.setattr(worker, "_last_weaknesses", None)
    worker.weakness_jobs()
    assert calls == []  # switched off in tests
    monkeypatch.setattr(get_settings(), "known_weaknesses_url", URL)
    worker.weakness_jobs()
    worker.weakness_jobs()
    assert calls == [URL]
    monkeypatch.setattr(worker, "_last_weaknesses", worker._last_weaknesses - 3600)
    worker.weakness_jobs()
    assert len(calls) == 2


def test_the_list_starts_empty():
    with dbmod.new_session() as db:
        assert db.scalar(select(func.count()).select_from(KnownWeakness)) == 0
        assert kw.fetched_at(db) is None
        assert kw.is_due(db, NOW)
