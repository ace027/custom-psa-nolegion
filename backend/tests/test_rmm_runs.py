"""RMM action runs started from a ticket (Phase 30): the user-token RMM calls, the token service
and the app adapter are faked; the database and RLS are real."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select, text

from app import db as dbmod
from app import rmm_runs, rmm_tokens, worker
from app.deps import Ctx
from app.errors import NotFound
from app.integrations import registry
from app.integrations.base import VendorError
from app.models import TicketRmmRun, User
from app.scope import Scope
from tests.test_rmm_device_sync import connect_rmm, link, rmm_dev
from tests.vendorfakes import run_sync, vendors  # noqa: F401

DEV = "aaaaaaaa-0000-0000-0000-0000000000d1"
AGENT = "bbbbbbbb-0000-0000-0000-0000000000a1"
CMD = "cccccccc-0000-0000-0000-0000000000c1"
DEF = "restart-spooler"


class FakeRmm:
    def __init__(self):
        self.calls, self.reads = [], []
        self.device = {"id": DEV, "hostname": "PC-1", "agent": {"id": AGENT}}
        self.catalog = [
            {"content_id": "other", "title": "Other"},
            {"content_id": DEF, "title": "Restart spooler", "params": []},
        ]
        self.answer: httpx.Response | None = None  # forced answer for every user call
        self.tokens: Exception | None = None
        self.run: dict | None = None
        self.run_error: Exception | None = None

    def request_as_user(self, token, method, path, params, body):
        self.calls.append((token, method, path, body))
        if self.answer is not None:
            return self.answer
        if path == f"/api/v1/devices/{DEV}":
            return httpx.Response(200, json=self.device)
        if path == "/api/v1/catalog":
            return httpx.Response(200, json=self.catalog)
        if path == f"/api/v1/agents/{AGENT}/actions" and method == "POST":
            return httpx.Response(202, json={"cmd_id": CMD})
        return httpx.Response(404, json={"error": "not found"})

    def get_action_run(self, cmd_id):
        self.reads.append(cmd_id)
        if self.run_error:
            raise self.run_error
        return self.run

    def access_token(self, db, user, integration, now, force_refresh=False):
        if self.tokens:
            raise self.tokens
        return "user-token"


@pytest.fixture
def env(admin, make_org, vendors, owner, monkeypatch):  # noqa: F811
    org = make_org("Acme Corp")
    link(owner, org)
    i = connect_rmm(admin, vendors, [rmm_dev(DEV, "PC-1")])
    run_sync(i["id"])
    asset = owner.execute(text("SELECT id FROM assets")).scalar_one()
    t = admin.post("/api/v1/tickets", json={"organization_id": org["id"], "subject": "Spooler"})
    owner.execute(
        text("UPDATE tickets SET asset_id = :a WHERE id = :t"), {"a": asset, "t": t.json()["id"]}
    )
    fake = FakeRmm()
    monkeypatch.setattr(registry, "build_adapter", lambda integration: fake)
    monkeypatch.setattr(rmm_tokens, "access_token", fake.access_token)
    fake.org, fake.ticket = org["id"], t.json()["id"]
    return fake


def start(client, ticket_id, definition=DEF, params=None):
    return client.post(
        f"/api/v1/tickets/{ticket_id}/rmm-runs",
        json={"definition_content_id": definition, "params": params or {}},
    )


def entries(owner):
    return owner.execute(
        text(
            "SELECT user_id, entry_type, billable, minutes_actual, minutes_billable"
            " FROM time_entries ORDER BY id"
        )
    ).all()


def notes(owner):
    return owner.execute(text("SELECT body FROM ticket_notes ORDER BY id")).scalars().all()


def finalize(run, now=None):
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        row = db.scalars(select(TicketRmmRun)).one()
        changed = rmm_runs.finalize(db, row, run, now or datetime.now(UTC))
        db.commit()
        return changed


def test_start_stores_a_queued_row_and_a_note_with_the_users_token(login, env, owner):
    tech = login("tech")
    r = start(tech, env.ticket, params={"service": "Spooler"})
    assert r.status_code == 201, r.text
    run = r.json()
    assert (run["cmd_id"], run["status"], run["title"]) == (CMD, "queued", "Restart spooler")
    assert (run["device_id"], run["agent_id"], run["started_by"]) == (DEV, AGENT, tech.user["id"])
    assert {c[0] for c in env.calls} == {"user-token"}
    method, path, body = env.calls[-1][1:]
    assert (method, path) == ("POST", f"/api/v1/agents/{AGENT}/actions")
    assert b'"definition_content_id": "restart-spooler"' in body and b"Spooler" in body
    assert "Started Restart spooler on PC-1" in notes(owner)
    vis = owner.execute(text("SELECT visibility FROM ticket_notes ORDER BY id DESC LIMIT 1"))
    assert vis.scalar() == "internal"
    assert entries(owner) == []
    listed = tech.get(f"/api/v1/tickets/{env.ticket}/rmm-runs")
    assert listed.status_code == 200 and [x["cmd_id"] for x in listed.json()] == [CMD]
    assert env.reads == []  # younger than 30 s: no refresh


@pytest.mark.parametrize("refreshes", [False, True])
def test_the_device_is_locked_until_the_run_is_saved(login, env, monkeypatch, refreshes):
    free = []

    def request(token, method, path, params, body):
        if method != "POST":
            return FakeRmm.request_as_user(env, token, method, path, params, body)
        with dbmod.new_session() as db:
            key = func.hashtextextended(f"rmm-run:{DEV}", 0)
            free.append(db.scalar(select(func.pg_try_advisory_xact_lock(key))))
        if refreshes and len(free) == 1:
            return httpx.Response(401, content=b"")  # the token refresh commits
        return httpx.Response(202, json={"cmd_id": CMD})

    monkeypatch.setattr(env, "request_as_user", request)
    assert start(login("tech"), env.ticket).status_code == 201
    assert free == [False] * (2 if refreshes else 1)


def test_an_rmm_refusal_keeps_its_message(login, env, monkeypatch):
    def request(token, method, path, params, body):
        if method == "POST":
            return httpx.Response(422, json={"error": "name: required but missing"})
        return FakeRmm.request_as_user(env, token, method, path, params, body)

    monkeypatch.setattr(env, "request_as_user", request)
    r = start(login("tech"), env.ticket)
    assert r.status_code == 422 and r.json() == {"detail": "name: required but missing"}


def test_ticket_without_rmm_asset_is_409(login, env, owner):
    owner.execute(text("UPDATE tickets SET asset_id = NULL"))
    r = start(login("tech"), env.ticket)
    assert r.status_code == 409 and r.json()["detail"] == "This ticket has no RMM device"
    assert env.calls == []


def test_device_without_agent_is_409_and_unknown_catalog_item_is_422(login, env, owner):
    tech = login("tech")
    assert start(tech, env.ticket, definition="nope").status_code == 422
    env.device = {"id": DEV, "hostname": "PC-1", "agent": None}
    assert start(tech, env.ticket).status_code == 409
    assert owner.execute(text("SELECT count(*) FROM ticket_rmm_runs")).scalar() == 0


@pytest.mark.parametrize(
    "role, definition, status",
    [("manager", DEF, 403), ("manager", "plain", 201), ("tech", DEF, 201)],
)
def test_a_script_needs_the_full_access_shell_permission(login, env, role, definition, status):
    env.catalog = [
        {"content_id": DEF, "title": "Fix it", "capability": "script"},
        {"content_id": "plain", "title": "Restart", "capability": "service"},
    ]
    assert start(login(role), env.ticket, definition).status_code == status
    assert ("POST" in {c[1] for c in env.calls}) == (status == 201)


@pytest.mark.parametrize("role", ["billing", "read_only"])
def test_roles_without_rmm_act_are_refused(login, env, role):
    assert start(login(role), env.ticket).status_code == 403
    assert env.calls == []


def test_another_orgs_ticket_is_404_and_its_runs_are_hidden_by_rls(login, env, make_org):
    tech = login("tech")
    assert start(tech, env.ticket).status_code == 201
    other = make_org("Other Co")["id"]
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, str(other))
        ctx = Ctx(db=db, user=db.get(User, tech.user["id"]), scope=Scope.orgs(other))
        with pytest.raises(NotFound):
            rmm_runs.start(ctx, env.ticket, DEF, {}, datetime.now(UTC))
        assert db.scalars(select(TicketRmmRun)).all() == []
    assert start(tech, 999999).status_code == 404


def test_finalize_logs_one_rounded_up_automation_entry_once(login, env, owner):
    tech = login("tech")
    created = datetime.fromisoformat(start(tech, env.ticket).json()["created_at"])
    run = {"status": "succeeded", "finished_at": (created + timedelta(seconds=61)).isoformat()}
    assert finalize(run) is True
    assert finalize(run) is False
    assert entries(owner) == [(tech.user["id"], "automation", False, 2, 0)]
    row = owner.execute(text("SELECT status, time_entry_id FROM ticket_rmm_runs")).one()
    assert row.status == "succeeded" and row.time_entry_id is not None
    assert notes(owner)[-1] == (
        "RMM action Restart spooler succeeded. Logged 2 min of automation time."
    )


def test_rejected_run_logs_no_time_and_keeps_the_reason(login, env, owner):
    created = datetime.fromisoformat(start(login("tech"), env.ticket).json()["created_at"])
    run = {"status": "rejected", "reason": "agent too old", "finished_at": created.isoformat()}
    assert finalize(run) is True
    assert entries(owner) == []
    assert "Reason: agent too old" in notes(owner)[-1] and "Logged" not in notes(owner)[-1]
    reason = owner.execute(text("SELECT reason FROM ticket_rmm_runs")).scalar()
    assert reason == "agent too old"


@pytest.mark.parametrize("status, logged", [("expired", False), ("failed", True)])
def test_run_queued_for_days_finalizes_without_error(login, env, owner, status, logged):
    start(login("tech"), env.ticket)
    owner.execute(text("UPDATE ticket_rmm_runs SET created_at = now() - interval '3 days'"))
    assert finalize({"status": status}) is True
    row = owner.execute(text("SELECT status, time_entry_id FROM ticket_rmm_runs")).one()
    assert row.status == status and (row.time_entry_id is not None) == logged
    assert [e.minutes_actual for e in entries(owner)] == ([1440] if logged else [])


@pytest.mark.parametrize("blocker", ["locked_week", "no_work_type"])
def test_run_still_goes_final_when_no_time_can_be_logged(login, env, owner, blocker):
    tech = login("tech")
    created = datetime.fromisoformat(start(tech, env.ticket).json()["created_at"])
    if blocker == "locked_week":
        owner.execute(
            text(
                "INSERT INTO timesheets (user_id, week_start, status) VALUES (:u, :w, 'submitted')"
            ),
            {"u": tech.user["id"], "w": (created - timedelta(days=created.weekday())).date()},
        )
    else:
        owner.execute(text("UPDATE work_types SET archived_at = now()"))
    run = {"status": "succeeded", "finished_at": (created + timedelta(seconds=90)).isoformat()}
    assert finalize(run) is True
    row = owner.execute(text("SELECT status, time_entry_id FROM ticket_rmm_runs")).one()
    assert (row.status, row.time_entry_id) == ("succeeded", None)
    assert entries(owner) == []
    assert "Logged" not in notes(owner)[-1]


def test_get_refreshes_an_old_queued_row_that_finished(login, env, owner):
    tech = login("tech")
    start(tech, env.ticket)
    owner.execute(text("UPDATE ticket_rmm_runs SET created_at = now() - interval '5 minutes'"))
    env.run = {"status": "queued"}
    assert tech.get(f"/api/v1/tickets/{env.ticket}/rmm-runs").json()[0]["status"] == "queued"
    env.run_error = VendorError("RMM down")
    assert tech.get(f"/api/v1/tickets/{env.ticket}/rmm-runs").json()[0]["status"] == "queued"
    assert entries(owner) == []
    env.run_error = None
    env.run = {"status": "failed", "reason": "exit 1", "finished_at": None}
    [run] = tech.get(f"/api/v1/tickets/{env.ticket}/rmm-runs").json()
    assert (run["status"], run["reason"]) == ("failed", "exit 1")
    assert run["finished_at"] and run["time_entry_id"]
    assert [e.minutes_actual for e in entries(owner)] == [6]  # 5 min and a moment, rounded up
    assert env.reads == [CMD, CMD, CMD]


@pytest.mark.parametrize(
    "answer, status, code",
    [
        (httpx.Response(403, content=b""), 403, "rmm_forbidden"),
        (httpx.Response(503, content=b""), 502, "rmm_unavailable"),
        (httpx.ConnectError("boom"), 502, "rmm_unavailable"),
    ],
)
def test_rmm_errors_use_the_proxy_codes(login, env, owner, monkeypatch, answer, status, code):
    if isinstance(answer, Exception):

        def boom(*a):
            raise answer

        monkeypatch.setattr(env, "request_as_user", boom)
    else:
        env.answer = answer
    r = start(login("tech"), env.ticket)
    assert r.status_code == status and r.json()["detail"]["code"] == code
    assert owner.execute(text("SELECT count(*) FROM ticket_rmm_runs")).scalar() == 0


def test_rmm_401_twice_and_missing_consent_are_consent_required(login, env):
    tech = login("tech")
    env.answer = httpx.Response(401, content=b"")
    r = start(tech, env.ticket)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "rmm_consent_required"
    assert len(env.calls) == 2
    env.answer, env.calls = None, []
    env.tokens = rmm_tokens.RmmConsentRequired()
    r = start(tech, env.ticket)
    assert r.status_code == 409 and r.json()["detail"] == {
        "code": "rmm_consent_required",
        "connect_url": "/api/v1/auth/rmm/connect",
    }
    assert env.calls == []


@pytest.mark.parametrize(
    "age, final", [("1 minute", False), ("20 minutes", True), ("8 days", False)]
)
def test_the_worker_finishes_a_run_whose_webhook_never_came(login, env, owner, age, final):
    start(login("tech"), env.ticket)
    owner.execute(
        text("UPDATE ticket_rmm_runs SET created_at = now() - CAST(:a AS interval)"), {"a": age}
    )
    env.run = {"status": "expired", "finished_at": None}
    worker.rmm_run_jobs()
    status = owner.execute(text("SELECT status FROM ticket_rmm_runs")).scalar()
    assert status == ("expired" if final else "queued")
    assert entries(owner) == []
    assert ("expired before the agent ran it" in notes(owner)[-1]) is final
