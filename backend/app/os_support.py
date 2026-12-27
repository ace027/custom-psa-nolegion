"""When Microsoft stops sending security updates for a Windows version.

The dates are kept here by hand so no outside service is called. Each is the last day with free
updates, from the Microsoft pages named beside it. Paid Extended Security Updates are not counted:
nothing tells us whether a client bought them. When you review the table, move REVIEWED_ON."""

import re
from datetime import date, timedelta

REVIEWED_ON = date(2026, 12, 27)
REVIEW_EVERY_DAYS = 180
ENDING_SOON_DAYS = 90

# https://learn.microsoft.com/windows/release-health/windows-server-release-info
# https://learn.microsoft.com/lifecycle/products/windows-server-2012-r2 and windows-server-2012
_SERVER = {
    26100: date(2034, 11, 14),  # Server 2025
    20348: date(2031, 10, 14),  # Server 2022
    17763: date(2029, 1, 9),  # Server 2019
    14393: date(2027, 1, 12),  # Server 2016
    9600: date(2023, 10, 10),  # Server 2012 R2
    9200: date(2023, 10, 10),  # Server 2012
}

# build: (Home and Pro, Enterprise and Education)
# https://learn.microsoft.com/lifecycle/products/windows-11-home-and-pro
# https://learn.microsoft.com/lifecycle/products/windows-11-enterprise-and-education
# https://learn.microsoft.com/lifecycle/products/windows-10-home-and-pro
# https://learn.microsoft.com/lifecycle/products/windows-10-enterprise-and-education
_CLIENT = {
    26300: (date(2028, 10, 10), date(2029, 10, 9)),  # 11 26H2
    28000: (date(2028, 3, 14), date(2029, 3, 13)),  # 11 26H1
    26200: (date(2027, 10, 12), date(2028, 10, 10)),  # 11 25H2
    26100: (date(2026, 10, 13), date(2027, 10, 12)),  # 11 24H2
    22631: (date(2025, 11, 11), date(2026, 11, 10)),  # 11 23H2
    22621: (date(2024, 10, 8), date(2025, 10, 14)),  # 11 22H2
    22000: (date(2023, 10, 10), date(2024, 10, 8)),  # 11 21H2
    19045: (date(2025, 10, 14), date(2025, 10, 14)),  # 10 22H2
    19044: (date(2023, 6, 13), date(2024, 6, 11)),  # 10 21H2
    19043: (date(2022, 12, 13), date(2022, 12, 13)),  # 10 21H1
    19042: (date(2022, 5, 10), date(2023, 5, 9)),  # 10 20H2
    19041: (date(2021, 12, 14), date(2021, 12, 14)),  # 10 2004
    18363: (date(2021, 5, 11), date(2022, 5, 10)),  # 10 1909
    18362: (date(2020, 12, 8), date(2020, 12, 8)),  # 10 1903
    17763: (date(2020, 11, 10), date(2021, 5, 11)),  # 10 1809
    17134: (date(2019, 11, 12), date(2021, 5, 11)),  # 10 1803
    16299: (date(2019, 4, 9), date(2020, 10, 13)),  # 10 1709
    15063: (date(2018, 10, 9), date(2019, 10, 8)),  # 10 1703
    14393: (date(2018, 4, 10), date(2019, 4, 9)),  # 10 1607
    10586: (date(2017, 10, 10), date(2017, 10, 10)),  # 10 1511
    10240: (date(2017, 5, 9), date(2017, 5, 9)),  # 10 1507
}

# build: (Enterprise LTSC, IoT Enterprise LTSC)
# https://learn.microsoft.com/lifecycle/products/windows-11-enterprise-ltsc-2024
# https://learn.microsoft.com/windows/release-health/release-information
# https://learn.microsoft.com/windows/release-health/windows11-release-information
_LTSC: dict[int, tuple[date, date | None]] = {
    26100: (date(2029, 10, 9), date(2034, 10, 10)),  # LTSC 2024
    19044: (date(2027, 1, 12), date(2032, 1, 13)),  # LTSC 2021
    17763: (date(2029, 1, 9), date(2029, 1, 9)),  # LTSC 2019
    # https://learn.microsoft.com/lifecycle/products/windows-10-2016-ltsb (no IoT date given)
    14393: (date(2026, 10, 13), None),  # LTSB 2016
    # https://learn.microsoft.com/lifecycle/products/windows-10-2015-ltsb (no IoT date given)
    10240: (date(2025, 10, 14), None),  # LTSB 2015
}

_BUILD = re.compile(r"\(build (\d+)\)")


def support_ends(os_family: str | None, os_version: str | None) -> date | None:
    """The last day of free security updates, or None when the version or edition is not known.

    The RMM reports e.g. "Windows 10 Pro 24H2 (build 26100)". Only the build is trusted for the
    version: Windows 11 still calls itself "Windows 10" in the registry the agent reads."""
    if os_family != "windows" or not isinstance(os_version, str):
        return None
    m = _BUILD.search(os_version)
    if m is None:
        return None
    build = int(m.group(1))
    name = os_version[: m.start()].lower()
    if "server" in name:
        return _SERVER.get(build)
    if "ltsc" in name or "ltsb" in name:
        pair = _LTSC.get(build)
        return pair and pair[1 if "iot" in name else 0]
    pair = _CLIENT.get(build)
    if pair is None:
        return None
    words = set(re.findall(r"[a-z]+", name))
    if words & {"home", "pro", "se"}:  # before Education: "Pro Education" follows Pro
        return pair[0]
    if words & {"enterprise", "education"}:
        return pair[1]
    return None


def table_is_stale(on: date) -> bool:
    return on - REVIEWED_ON > timedelta(days=REVIEW_EVERY_DAYS)
