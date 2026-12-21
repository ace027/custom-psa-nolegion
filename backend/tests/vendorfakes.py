"""In-memory stand-ins for vendors. No test touches a real API."""

from collections import defaultdict
from datetime import date

import pytest

from app import db as dbmod
from app.asset_sync import sync_integration
from app.deps import Ctx
from app.integrations import registry
from app.integrations.base import (
    RemoteAlert,
    RemoteArticle,
    RemoteAsset,
    RemoteClient,
    VendorError,
)
from app.models import Integration
from app.scope import Scope


class FakeVendor:
    """Adapter double. `clients` maps external id -> name; `assets` maps client id -> records."""

    def __init__(self):
        self.clients: dict[str, str] = {}
        self.assets: dict[str, list[RemoteAsset]] = {}
        self.fail_clients = False
        self.fail_assets: set[str] = set()
        self.fail_test = False
        self.alerts: list[RemoteAlert] = []
        self.fail_alerts = False
        self.articles: list[RemoteArticle] = []
        self.fail_articles = False
        self.article_searches: list[tuple[str, str | None]] = []

    def test_connection(self):
        if self.fail_test:
            raise VendorError("RMM sign-in failed (HTTP 401)")

    def list_clients(self):
        if self.fail_clients:
            raise VendorError("vendor is down")
        return [RemoteClient(k, v) for k, v in self.clients.items()]

    def list_assets(self, client_id):
        if client_id in self.fail_assets:
            raise VendorError("vendor timed out")
        return list(self.assets.get(client_id, []))

    def list_alerts(self):
        if self.fail_alerts:
            raise VendorError("RMM returned HTTP 500 for /alerts")
        return list(self.alerts)

    def search_articles(self, query, company_external_id, limit=5):
        self.article_searches.append((query, company_external_id))
        if self.fail_articles:
            raise VendorError("Hudu request failed: ReadTimeout")
        return list(self.articles)


def alert(device, cond="c1", uid=None, severity="MAJOR", message="Disk low"):
    return RemoteAlert(
        external_id=uid or f"{device}-{cond}-1",
        device_external_id=device,
        condition_key=f"{device}:{cond}",
        severity=severity,
        message=message,
    )


def dev(ext, name="PC-1", serial="SN-ABCD-1234", kind="computer", end=None, **kw):
    return RemoteAsset(
        external_id=ext,
        name=name,
        kind=kind,
        serial=serial,
        manufacturer=kw.pop("manufacturer", "Dell"),
        model=kw.pop("model", "Latitude"),
        warranty_end=end if end is None or isinstance(end, date) else date.fromisoformat(end),
        **kw,
    )


@pytest.fixture
def vendors(monkeypatch):
    """One FakeVendor per integration id, handed out by build_adapter."""
    fakes: dict[int, FakeVendor] = defaultdict(FakeVendor)

    def build(integration: Integration):
        return fakes[integration.id]

    monkeypatch.setattr(registry, "build_adapter", build)
    return fakes


def run_sync(integration_id: int, adapter=None):
    """Run the worker's sync the way the worker does, in its own transaction."""
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        ctx = Ctx(db=db, user=None, scope=Scope.all())
        run = sync_integration(ctx, db.get(Integration, integration_id), adapter)
        db.commit()
        return {c.key: getattr(run, c.key) for c in type(run).__table__.columns}


RMM = {
    "kind": "rmm",
    "name": "Custom RMM",
    "base_url": "https://rmm.example.com",
    "credentials": {
        "tenant_id": "11111111-2222-3333-4444-555555555555",
        "client_id": "66666666-7777-8888-9999-000000000000",
        "client_secret": "super-secret-value",
    },
    "config": {"app_id_uri": "api://custom-rmm"},
}
# shortcut: alias for tests outside this plan that still import NINJA; drop when they move to RMM.
NINJA = RMM
HUDU = {
    "kind": "hudu",
    "name": "Hudu",
    "base_url": "https://hudu.example.com",
    "credentials": {"api_key": "hudu-key-abc"},
    "config": {"layouts": {"Switches": "network"}, "warranty_end_field": "Warranty Expiration"},
}
