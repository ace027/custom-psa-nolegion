"""The Hudu adapter, against a fake HTTP server (httpx.MockTransport)."""

import json
from datetime import date

import httpx
import pytest

from app.integrations.base import VendorError
from app.integrations.hudu import HuduClient


def hudu(handler, **cfg):
    config = {
        "layouts": {"Switches": "network"},
        "warranty_end_field": "Warranty Expiration",
        **cfg,
    }
    return HuduClient("https://hudu.test", "key", config, httpx.MockTransport(handler))


def hudu_handler(req: httpx.Request):
    assert req.headers["x-api-key"] == "key" and req.method == "GET"
    path, page = req.url.path, int(req.url.params.get("page", 1))
    if path == "/api/v1/companies":
        return httpx.Response(
            200, json={"companies": [{"id": 3, "name": "Acme"}] if page == 1 else []}
        )
    if path == "/api/v1/asset_layouts":
        lay = [{"id": 5, "name": "Switches"}, {"id": 6, "name": "Passwords"}]
        return httpx.Response(200, json={"asset_layouts": lay if page == 1 else []})
    assert req.url.params["company_id"] == "3"
    assets = [
        {
            "id": 1,
            "name": "Core",
            "asset_layout_id": 5,
            "primary_serial": "SW-1",
            "primary_model": "C9300",
            "primary_manufacturer": "Cisco",
            "archived": False,
            "fields": [{"label": "Warranty Expiration", "value": "03/15/2027"}],
        },
        {"id": 2, "name": "Old", "asset_layout_id": 5, "archived": True, "fields": []},
        {"id": 3, "name": "Secret doc", "asset_layout_id": 6, "fields": []},
    ]
    return httpx.Response(200, json={"assets": assets if page == 1 else []})


def test_hudu_imports_only_configured_layouts_and_parses_warranty():
    c = hudu(hudu_handler)
    assert [x.name for x in c.list_clients()] == ["Acme"]
    (a,) = c.list_assets("3")  # archived and unlisted layouts are skipped
    assert (a.name, a.kind, a.serial, a.model) == ("Core", "network", "SW-1", "C9300")
    assert a.warranty_end == date(2027, 3, 15)


def test_hudu_without_a_warranty_field_leaves_warranty_unknown():
    (a,) = hudu(hudu_handler, warranty_end_field=None).list_assets("3")
    assert a.warranty_end is None


def test_hudu_error_status_is_a_vendor_error():
    with pytest.raises(VendorError):
        hudu(lambda r: httpx.Response(403, text=json.dumps({"error": "nope"}))).test_connection()
