"""The neutral shape every vendor adapter returns. Adapters only READ from vendors."""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Protocol

KINDS = ("computer", "server", "network", "other")
# Custom-RMM device fields kept on asset_sources.data when the adapter reports them in `extra`
DEVICE_FIELDS = (
    "os_family",
    "os_version",
    "status",
    "agent_status",
    "agent_version",
    "offline_since",
    "security",
    "patches",
    "software",
)
# Read by separate calls. When one fails its key is left out, and the sync keeps the last answer;
# None means the RMM has no answer for the device.
SEPARATE_FIELDS = ("security", "patches", "software")
SEVERITIES = ("NONE", "MINOR", "MODERATE", "MAJOR", "CRITICAL")


class VendorError(Exception):
    """A vendor call failed. The message must never contain credentials."""


@dataclass
class RemoteClient:
    external_id: str
    name: str


@dataclass
class RemoteAsset:
    external_id: str
    name: str
    kind: str = "other"
    manufacturer: str | None = None
    model: str | None = None
    serial: str | None = None
    warranty_start: date | None = None
    warranty_end: date | None = None
    last_seen: datetime | None = None
    extra: dict = field(default_factory=dict)

    def as_data(self) -> dict:
        """JSON stored on asset_sources (exactly what this vendor reported)."""
        return {
            "name": self.name,
            "kind": self.kind,
            "manufacturer": self.manufacturer,
            "model": self.model,
            "serial": self.serial,
            "warranty_start": self.warranty_start.isoformat() if self.warranty_start else None,
            "warranty_end": self.warranty_end.isoformat() if self.warranty_end else None,
            "last_seen": self.last_seen.isoformat() if self.last_seen else None,
            **{k: self.extra[k] for k in DEVICE_FIELDS if k in self.extra},
        }


@dataclass
class RemoteAlert:
    external_id: str
    device_external_id: str
    condition_key: str
    severity: str
    message: str
    created_at: datetime | None = None


@dataclass
class RemoteArticle:
    """A Hudu article reference. Never carries the article content."""

    id: str
    title: str
    url: str
    updated_at: datetime | None
    scope: str  # "client" (the ticket's company) or "global" (no company)


class Adapter(Protocol):
    def test_connection(self) -> None: ...
    def list_clients(self) -> list[RemoteClient]: ...
    def list_assets(self, client_external_id: str) -> list[RemoteAsset]: ...


class AlertAdapter(Protocol):
    """Separate from Adapter: RMMs that are polled for alerts (none today); the custom RMM pushes
    alerts by webhook, and Hudu reports none."""

    def list_alerts(self) -> list[RemoteAlert]: ...
