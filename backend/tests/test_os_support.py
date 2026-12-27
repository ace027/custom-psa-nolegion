"""Windows support dates: which build and edition maps to which date, and what stays unknown."""

from datetime import date, timedelta

import pytest

from app import os_support
from app.os_support import support_ends


@pytest.mark.parametrize(
    "version, ends",
    [
        # Windows 11 still reports itself as "Windows 10" in the registry; the build decides
        ("Windows 10 Pro 24H2 (build 26100)", date(2026, 10, 13)),
        ("Windows 10 Enterprise 24H2 (build 26100)", date(2027, 10, 12)),
        ("Windows 11 Pro Education 24H2 (build 26100)", date(2026, 10, 13)),
        ("Windows 10 Education 24H2 (build 26100)", date(2027, 10, 12)),
        ("Windows 10 Enterprise LTSC 2024 24H2 (build 26100)", date(2029, 10, 9)),
        ("Windows 10 IoT Enterprise LTSC 2021 21H2 (build 19044)", date(2032, 1, 13)),
        ("Windows 10 Enterprise 2016 LTSB  (build 14393)", date(2026, 10, 13)),
        ("Windows 10 Enterprise 2015 LTSB  (build 10240)", date(2025, 10, 14)),
        ("Windows 10 Pro  (build 10240)", date(2017, 5, 9)),
        ("Windows Server 2025 Standard 24H2 (build 26100)", date(2034, 11, 14)),
        ("Windows Server 2016 Standard  (build 14393)", date(2027, 1, 12)),
        ("Windows Server 2012 R2 Standard  (build 9600)", date(2023, 10, 10)),
    ],
)
def test_build_and_edition_pick_the_date(version, ends):
    assert support_ends("windows", version) == ends


@pytest.mark.parametrize(
    "family, version",
    [
        ("windows", None),
        ("windows", "Windows 11 Pro"),  # no build
        ("windows", " 24H2 (build 26100)"),  # no edition
        ("windows", "Windows 11 Pro 30H2 (build 99999)"),
        ("windows", "Windows Server 2022 Datacenter 23H2 (build 25398)"),  # annual channel
        ("windows", "Windows 10 IoT Enterprise 2016 LTSB  (build 14393)"),
        ("linux", "Debian 13"),
        (None, None),
    ],
)
def test_anything_not_recognised_is_unknown(family, version):
    assert support_ends(family, version) is None


def test_the_table_asks_to_be_reviewed():
    due = os_support.REVIEWED_ON + timedelta(days=os_support.REVIEW_EVERY_DAYS)
    assert not os_support.table_is_stale(due)
    assert os_support.table_is_stale(due + timedelta(days=1))
