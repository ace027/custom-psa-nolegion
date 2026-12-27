"""One client's security summary in the client's words, for the portal.

It holds counts and never a device's name: a list of weak devices is the most damaging thing to
leak. It always says what was not measured, so "no problems" never reads as "all is well"."""

from app import os_support, security_score
from app import security_posture as posture
from app import security_settings as settings
from app.deps import Ctx
from app.errors import NotFound

LABELS = {
    "os": "Windows version that Microsoft no longer supports",
    "os_ending": f"Windows support ends within {os_support.ENDING_SOON_DAYS} days",
    "updates": "Missing Windows security updates",
    "software": "Program with a known weakness",
    "antivirus": "Antivirus off or out of date",
    "encryption": "Drive not protected by BitLocker",
    "firewall": "Firewall off",
    "administrators": f"More than {settings.MANY_ADMINS} administrator accounts",
    "remote_desktop": "Remote Desktop open before sign-in",
    "smb1": "Outdated file sharing on (SMB 1)",
    "uac": "User Account Control off",
    "secure_boot": "Secure Boot off",
    "tpm": "No working security chip (TPM)",
    "silent": f"No contact for over {posture.SILENT_AFTER_DAYS} days",
    "unmanaged": "Not monitored by us",
    "warranty": "Warranty ended",
}
NOT_MEASURED = (
    "Weaknesses in most programs: we check a limited list of known ones",
    "Network equipment and firewalls",
    "Services that can be reached from the internet",
    "Microsoft 365 settings",
    "Leaked passwords",
    "Security settings of Mac and Linux devices",
    "Backups",
    "Open monitoring alerts",
)


def _row(check: str, c: dict) -> dict:
    """How many devices have the problem, and how many could not be checked for it."""
    accepted = c["accepted"].get(check, 0)
    row = {"check": check, "label": LABELS[check], "accepted": accepted, "not_measured": None}
    row["problems"] = c[check]
    if not c["devices"]:  # zero of nothing would read as "all clear"
        row["problems"] = None
    if row["problems"] is None:
        return row
    # The agent answers these, so computers and servers without it were not checked.
    without_agent = (c["unmanaged"] or 0) + c["accepted"].get("unmanaged", 0)
    if check == "warranty":
        row["not_measured"] = c["warranty_unknown"]
    elif check == "unmanaged":
        row["not_measured"] = 0
    elif check == "silent":
        row["not_measured"] = c["silent_unknown"] + without_agent
    elif check in ("os", "os_ending"):
        row["not_measured"] = c["os_unknown"] + without_agent
    else:
        row["not_measured"] = c["settings_unknown"].get(check, 0) + without_agent
    return row


def summary(ctx: Ctx, organization_id: int) -> dict:
    data = posture.overview(ctx, organization_id)
    if not data["clients"]:  # an inactive client
        raise NotFound("Organization not found")
    c = data["clients"][0]
    return {
        "as_of": data["rmm_synced_at"],
        "out_of_date": data["rmm_stale"] or c["rmm_stale"],
        "devices": c["devices"],
        "score": c["score"],
        "coverage": c["coverage"],
        "min_coverage": security_score.MIN_COVERAGE,
        "checks": [_row(k, c) for k in LABELS],
        "not_measured": list(NOT_MEASURED),
    }
