import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.middleware.sessions import SessionMiddleware

from app.config import get_settings
from app.context import client_ip_var, request_id_var
from app.errors import Conflict, Forbidden, NotFound
from app.routers import (
    api_keys,
    assets,
    auth,
    automation,
    billing,
    config,
    credit_memos,
    crm,
    csat,
    dashboards,
    expenses,
    health,
    holidays,
    integrations,
    invoices,
    late_fees,
    notices,
    onboarding,
    oncall,
    organizations,
    payments,
    portal,
    procurement,
    projects,
    quotes,
    reports,
    rmm,
    rmm_events,
    rmm_webhooks,
    scheduling,
    search,
    security,
    ticket_config,
    ticket_links,
    tickets,
    timekeeping,
    users,
    webhooks,
)
from app.uploads import BodyLimitMiddleware

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
# Server-to-server receivers authenticated by a body signature; no browser cookie is involved.
SIGNED_WEBHOOK_PREFIX = "/api/v1/rmm/webhooks/"


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="PSA API",
        version="0.1.0",
        description="Custom PSA for a small MSP. Interactive docs at /api/v1/docs.",
        docs_url="/api/v1/docs",
        openapi_url="/api/v1/openapi.json",
        redoc_url=None,
    )

    app.add_middleware(BodyLimitMiddleware)  # first, so its refusal reaches the route as a 413

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex
        request_id_var.set(rid[:64])
        client_ip_var.set(request.client.host if request.client else None)
        # CSRF defense in depth on top of SameSite=Lax: a cross-site form/fetch cannot add this
        # header without a CORS preflight, which we never allow.
        # Bearer API keys are never attached by browsers on their own, so they are exempt.
        bearer_key = request.headers.get("authorization", "").startswith("Bearer psa_")
        if (
            request.method in UNSAFE
            and not bearer_key
            and not request.url.path.startswith(SIGNED_WEBHOOK_PREFIX)
            and request.headers.get("x-requested-with") != "psa"
        ):
            return JSONResponse({"detail": "Missing X-Requested-With header"}, status_code=403)
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers.setdefault("Cache-Control", "no-store")  # event streams set their own
        return response

    # Only holds the short-lived OIDC state/nonce during the login redirect.
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.session_secret,
        session_cookie="psa_oidc_state",
        max_age=600,
        same_site="lax",
        https_only=settings.is_production,
    )

    @app.exception_handler(NotFound)
    async def _nf(_: Request, exc: NotFound):
        return JSONResponse({"detail": str(exc)}, status_code=404)

    @app.exception_handler(Conflict)
    async def _cf(_: Request, exc: Conflict):
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.exception_handler(Forbidden)
    async def _fb(_: Request, exc: Forbidden):
        return JSONResponse({"detail": str(exc)}, status_code=403)

    app.include_router(health.router)
    for r in (
        auth.router,
        organizations.router,
        users.router,
        tickets.router,
        config.router,
        billing.router,
        invoices.router,
        credit_memos.router,
        late_fees.router,
        payments.router,
        notices.router,
        reports.router,
        dashboards.router,
        quotes.router,
        integrations.router,
        assets.router,
        security.router,
        search.router,
        holidays.router,
        ticket_config.router,
        ticket_links.router,
        csat.router,
        timekeeping.router,
        scheduling.router,
        oncall.router,
        expenses.router,
        portal.router,
        api_keys.router,
        webhooks.router,
        rmm.router,
        rmm_events.router,
        rmm_webhooks.router,
        automation.router,
        projects.router,
        crm.router,
        procurement.router,
        onboarding.router,  # always mounted; 404 unless ONBOARDING_ENABLED
    ):
        app.include_router(r, prefix="/api/v1")
    return app


app = create_app()
