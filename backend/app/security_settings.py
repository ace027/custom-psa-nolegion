"""What the RMM agent read on one device, judged one setting at a time. Nothing here asks a device.

Each setting is "ok", "bad" with what is wrong, or "unknown" with why it was not measured. A setting
that could not be read, or was read too long ago, is always unknown, never ok and never bad."""

from collections.abc import Callable
from datetime import datetime, timedelta

from app import software_rules

MAX_AGE_DAYS = 14  # an older answer says little about the device now
OLD_DEFINITIONS_DAYS = 7
MANY_ADMINS = 3  # more accounts and groups than this in the Administrators group is a problem

OK, BAD, UNKNOWN = "ok", "bad", "unknown"
Result = tuple[str, str | None]
FINE: Result = (OK, None)

NOT_SENT = "The agent has not sent this yet"
NOT_SCANNED = "No Windows update scan has finished yet"
NOT_WINDOWS = "Only read on Windows"
NO_RULES = "There are no rules for programs yet"
OLD_RULES = "The rules changed. The next RMM sync checks the programs again"
MAX_NAMED = 5  # programs spelled out per device
UNREADABLE = "The agent's answer could not be understood"


def _day(at: datetime) -> str:
    return f"{at.day} {at:%b %Y}"


def _when(value: object) -> datetime | None:
    try:
        at = datetime.fromisoformat(value) if isinstance(value, str) else None
    except ValueError:
        return None
    return at if at is None or at.tzinfo else at.astimezone()


def _bool(v: object) -> bool:
    """A real true or false. Anything else, null included, was not measured."""
    if not isinstance(v, bool):
        raise TypeError
    return v


def _encryption(v: dict) -> Result:
    if _bool(v["protected"]):
        return FINE
    return BAD, {
        "encrypted": "BitLocker protection is suspended",
        "encrypting": "The Windows drive is still being encrypted",
        "decrypting": "The Windows drive is being decrypted",
        "decrypted": "The Windows drive is not encrypted with BitLocker",
    }.get(v.get("state"), "BitLocker does not protect the Windows drive")


def _antivirus(v: dict) -> Result:
    on = [p for p in v["products"] if _bool(p["enabled"])]
    if not on:
        if v["source"] == "defender":
            return UNKNOWN, "Defender is off, and Windows Server does not list other antivirus"
        return BAD, "No antivirus is on"

    current = [_current(p) for p in on]
    names = ", ".join(p["name"] for p in on)
    if True in current:
        return FINE
    if None in current:
        return UNKNOWN, f"{names} is on, but Windows did not say how old its definitions are"
    return BAD, f"{names} is on with old definitions"


def _current(p: dict) -> bool | None:
    """Whether a product's definitions are recent; None when neither answer says."""
    up_to_date, age = p.get("up_to_date"), p.get("definitions_age_days")
    if up_to_date is False or (age is not None and age > OLD_DEFINITIONS_DAYS):
        return False
    return True if up_to_date is True or age is not None else None


def _firewall(v: dict) -> Result:
    off = [n for n in ("domain", "private", "public") if not _bool(v[n])]
    others = v.get("other_products")
    if not off or any(_bool(p["enabled"]) for p in others or []):
        return FINE
    unseen = ". Another firewall would not be seen here" if others is None else ""
    return BAD, f"Windows Firewall is off for {', '.join(off)} networks{unseen}"


def _administrators(v: dict) -> Result:
    active = [m for m in v["members"] if not m.get("disabled")]
    truncated = _bool(v["truncated"])
    if len(active) <= MANY_ADMINS and not truncated:
        return FINE
    more = "+" if truncated else ""
    return BAD, f"{len(active)}{more} administrators: " + ", ".join(
        m.get("name") or m["sid"] for m in active
    )


def _remote_desktop(v: dict) -> Result:
    nla = v.get("nla_required")
    if not _bool(v["enabled"]) or nla is True:
        return FINE
    if nla is not False:
        return UNKNOWN, "Remote Desktop is on, but Windows did not say if it asks for sign-in first"
    return BAD, "Remote Desktop is on and does not ask for sign-in first (NLA)"


def _flag(good: bool, problem: str) -> Callable[[bool], Result]:
    def judge(v: bool) -> Result:
        return FINE if _bool(v) is good else (BAD, problem)

    return judge


def _tpm(v: dict) -> Result:
    return FINE if _bool(v["present"]) else (BAD, "Windows finds no usable TPM")


# Check key: the agent's own name for the setting, and how it is judged.
_JUDGES: dict[str, tuple[str, Callable[..., Result]]] = {
    "encryption": ("encryption", _encryption),
    "antivirus": ("antivirus", _antivirus),
    "firewall": ("firewall", _firewall),
    "administrators": ("administrators", _administrators),
    "remote_desktop": ("remote_desktop", _remote_desktop),
    "smb1": ("smb1", _flag(False, "The file server accepts SMB 1")),
    "uac": ("uac", _flag(True, "User Account Control is off")),
    "secure_boot": ("secure_boot", _flag(True, "Secure Boot is off or not supported")),
    "tpm": ("tpm", _tpm),
}
SETTINGS = ("updates", "software", *_JUDGES)


def _too_old(at: datetime | None, synced: datetime) -> Result | None:
    if at is None:
        return UNKNOWN, UNREADABLE
    if synced - at > timedelta(days=MAX_AGE_DAYS):
        return UNKNOWN, f"Last read {_day(at)}, too long ago to count"
    return None


def _updates(patches: object, synced: datetime) -> Result:
    if not isinstance(patches, dict):
        return UNKNOWN, NOT_SCANNED
    if old := _too_old(_when(patches.get("scanned_at")), synced):
        return old
    n = patches.get("missing_security")
    if not isinstance(n, int):
        return UNKNOWN, UNREADABLE
    if n == 0:
        return FINE
    text = f"{n} security {'update' if n == 1 else 'updates'} missing"
    if oldest := _when(patches.get("oldest_security_released_at")):
        text += f", {'released' if n == 1 else 'the oldest released'} {_day(oldest)}"
    return BAD, text + (". Waiting for a restart" if patches.get("restart_required") else "")


def _software(sent: object, synced: datetime) -> Result:
    """Programs that our own rules match. Finding one counts even in an old or cut list's result;
    finding none counts only for a complete list, checked with the rules in use now."""
    if software_rules.version() is None:
        return UNKNOWN, NO_RULES
    if not isinstance(sent, dict):
        return UNKNOWN, NOT_SENT
    if old := _too_old(_when(sent.get("checked_at")), synced):
        return old
    if sent.get("error") is not None:
        return UNKNOWN, f"Could not be read: {sent['error'] or 'no reason given'}"
    try:
        affected = [
            f"{f['program']}, version {f['version']}: {f['cve']}, fixed in {f['fixed']}"
            for f in sent["affected"]
        ]
        unclear = sorted({f["program"] for f in sent["unclear"]})
        if affected:
            return BAD, _some(affected, "; ")
        if unclear:
            return UNKNOWN, (
                f"May have a known weakness: {_some(unclear, ', ')}. "
                "Windows shows no version or publisher that can be compared"
            )
        if sent["rules"] != software_rules.version():
            return UNKNOWN, OLD_RULES
        if _bool(sent["incomplete"]):
            return UNKNOWN, "The list of programs is incomplete"
    except (KeyError, TypeError):
        return UNKNOWN, UNREADABLE
    return FINE


def _some(names: list[str], between: str) -> str:
    more = len(names) - MAX_NAMED
    return between.join(names[:MAX_NAMED]) + (f" and {more} more" if more > 0 else "")


def judge(data: dict, synced: datetime) -> dict[str, Result]:
    """Every setting of one device, from its RMM record as last synced at `synced`."""
    if data.get("os_family") not in (None, "windows"):
        return dict.fromkeys(SETTINGS, (UNKNOWN, NOT_WINDOWS))
    out = {
        "updates": _updates(data.get("patches"), synced),
        "software": _software(data.get("software"), synced),
    }
    sent = data.get("security")
    if not isinstance(sent, dict):
        return out | dict.fromkeys(_JUDGES, (UNKNOWN, NOT_SENT))
    if old := _too_old(_when(sent.get("checked_at")), synced):
        return out | dict.fromkeys(_JUDGES, old)
    for key, (name, rule) in _JUDGES.items():
        try:
            check = sent["checks"][name]
            if check["value"] is None:
                out[key] = UNKNOWN, f"Could not be read: {check.get('error') or 'no reason given'}"
            else:
                out[key] = rule(check["value"])
        except (KeyError, TypeError, AttributeError):  # a newer or older agent's shape
            out[key] = UNKNOWN, UNREADABLE
    return out
