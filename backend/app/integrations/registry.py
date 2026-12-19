"""Builds an adapter from a stored integration. Tests replace `build_adapter` with a fake."""

from app import crypto
from app.integrations.base import Adapter, VendorError
from app.integrations.custom_rmm import RmmClient
from app.integrations.hudu import HuduClient
from app.integrations.ninjaone import NinjaOneClient
from app.models import Integration

CREDENTIAL_FIELDS = {
    "ninjaone": ("client_id", "client_secret"),
    "hudu": ("api_key",),
    "rmm": ("tenant_id", "client_id", "client_secret"),
}
RMM_KINDS = ("ninjaone", "rmm")
SYNC_KINDS = ("ninjaone", "hudu", "rmm")
ALERT_POLL_KINDS = ("ninjaone",)
ALERT_KINDS = ("ninjaone", "rmm")  # kinds with alert settings; rmm alerts arrive by webhook


def build_adapter(integration: Integration) -> Adapter:
    if not integration.credentials:
        raise VendorError("no credentials have been set")
    try:
        creds = crypto.decrypt_credentials(integration.credentials)
    except crypto.CredentialsKeyError as exc:
        raise VendorError(str(exc)) from exc
    if integration.kind == "ninjaone":
        return NinjaOneClient(integration.base_url, creds["client_id"], creds["client_secret"])
    if integration.kind == "rmm":
        try:
            return RmmClient(
                integration.base_url,
                creds["tenant_id"],
                creds["client_id"],
                creds["client_secret"],
                integration.config["app_id_uri"],
            )
        except KeyError as exc:
            raise VendorError("RMM integration is missing app_id_uri / tenant_id") from exc
    if integration.kind == "hudu":
        return HuduClient(integration.base_url, creds["api_key"], integration.config)
    raise VendorError(f"unknown integration kind {integration.kind}")
