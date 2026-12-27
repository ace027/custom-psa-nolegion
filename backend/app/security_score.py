"""One number for how well a set of devices is set up: the weighted share of measured checks that
pass, 0 to 100. Beside it always goes the coverage, the weighted share that was measured at all.

An accepted risk still fails here: accepting a problem does not make a device safer. Alerts,
check-ins and warranties are not scored, because they do not say how a device is set up. Programs
with a known weakness are not scored while our rules cover only a few of the entries on the list."""

from app import security_settings as settings

# How much each check counts: 5 for the usual ways in, 1 for what only helps when others fail.
WEIGHTS = {
    "os": 5,
    "updates": 5,
    "antivirus": 5,
    "encryption": 4,
    "firewall": 4,
    "remote_desktop": 3,
    "smb1": 3,
    "uac": 3,
    "administrators": 2,
    "secure_boot": 1,
    "tpm": 1,
}
MIN_COVERAGE = 50  # below this there is no score, only the coverage


def score(devices: list[dict[str, str]]) -> dict[str, int | None]:
    """Score and coverage from each device's status per check; a missing check was not measured.

    Both round down, so 100 means that every check passed or was measured."""
    total = sum(WEIGHTS.values()) * len(devices)
    if not total:
        return {"score": None, "coverage": None}
    passed = failed = 0
    for statuses in devices:
        for check, weight in WEIGHTS.items():
            status = statuses.get(check)
            passed += weight * (status == settings.OK)
            failed += weight * (status == settings.BAD)
    measured = passed + failed
    enough = measured * 100 >= MIN_COVERAGE * total
    return {
        "score": passed * 100 // measured if enough else None,
        "coverage": measured * 100 // total,
    }
