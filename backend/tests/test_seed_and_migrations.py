import pytest
from alembic.config import Config
from sqlalchemy import text

from alembic import command
from app import seed
from tests.conftest import biz_today


def test_seed_is_idempotent_and_usable(login, owner):
    seed.run()
    seed.run()
    assert owner.execute(text("SELECT count(*) FROM organizations")).scalar_one() == 4
    assert owner.execute(text("SELECT count(*) FROM users")).scalar_one() == 4
    assert owner.execute(text("SELECT count(*) FROM tickets")).scalar_one() == 12
    tech = login("tech", "tech@example.com")
    assert tech.get("/api/v1/organizations").json()["total"] == 4
    d = tech.get("/api/v1/dashboard").json()
    assert d["counts"]["open"] == 12 and d["counts"]["needs_triage"] == 1
    assert len(d["my_open"]) == 6
    assert owner.execute(text("SELECT count(*) FROM agreements")).scalar_one() == 4
    assert owner.execute(text("SELECT count(*) FROM product_charges")).scalar_one() == 1
    assert owner.execute(text("SELECT count(*) FROM assets")).scalar_one() == 5
    # billing history: last month finalized (one paid, one part-paid, a credit memo), this month draft
    runs = dict(
        owner.execute(text("SELECT status, count(*) FROM billing_runs GROUP BY status")).all()
    )
    assert runs == {"finalized": 1, "draft": 1}
    assert owner.execute(text("SELECT count(*) FROM payments")).scalar_one() == 2
    assert owner.execute(text("SELECT count(*) FROM credit_memos")).scalar_one() == 1
    biller = login("billing", "billing@example.com")
    runs_api = biller.get("/api/v1/billing-runs").json()
    items = runs_api["items"] if isinstance(runs_api, dict) else runs_api
    draft = next(r for r in items if r["status"] == "draft")
    assert draft["period_start"].startswith(biz_today().strftime("%Y-%m"))
    assert draft["invoice_count"] >= 3
    # sales and procurement demo: leads, two open deals, a completed survey with a draft quote,
    # a vendor and a draft purchase order that was never ordered (so no charges)
    counts = {
        t: owner.execute(text(f"SELECT count(*) FROM {t}")).scalar_one()  # noqa: S608
        for t in ("leads", "opportunities", "site_surveys", "quotes", "vendors", "purchase_orders")
    }
    assert counts == {
        "leads": 2,
        "opportunities": 2,
        "site_surveys": 1,
        "quotes": 1,
        "vendors": 1,
        "purchase_orders": 1,
    }
    assert owner.execute(text("SELECT status FROM purchase_orders")).scalar_one() == "draft"
    # admin demo: cost rates, one schedule, and a webhook and rule that are switched off
    admin_counts = {
        t: owner.execute(text(f"SELECT count(*) FROM {t}")).scalar_one()  # noqa: S608
        for t in ("report_schedules", "webhook_endpoints", "automation_rules", "api_keys")
    }
    assert admin_counts == {
        "report_schedules": 1,
        "webhook_endpoints": 1,
        "automation_rules": 1,
        "api_keys": 1,
    }
    assert not owner.execute(text("SELECT enabled FROM webhook_endpoints")).scalar_one()
    assert not owner.execute(text("SELECT enabled FROM automation_rules")).scalar_one()
    assert not owner.execute(
        text("SELECT count(*) FROM users WHERE cost_rate_cents IS NULL AND role <> 'read_only'")
    ).scalar_one()
    assert owner.execute(
        text("SELECT count(*) FROM quotes WHERE final_price_cents > 0")
    ).scalar_one()


def test_seed_refuses_production(monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "environment", "production")
    with pytest.raises(SystemExit):
        seed.run()


def test_migration_downgrade_and_upgrade_round_trip(owner_engine):
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    with owner_engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM organizations")).scalar_one() == 0


def test_migration_0032_reporting_tables_and_constraints(owner_engine, make_user):
    from sqlalchemy.exc import IntegrityError

    with owner_engine.connect() as c:
        assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0051"
    uid = make_user("admin")["id"]

    def schedule(**kw):
        row = {
            "n": "Weekly SLA",
            "r": "sla",
            "f": "weekly",
            "wd": 0,
            "dom": None,
            "ids": [uid],
            **kw,
        }
        with owner_engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO report_schedules (name, report, frequency, weekday, day_of_month,"
                    " recipient_user_ids) VALUES (:n, :r, :f, :wd, :dom, :ids)"
                ),
                row,
            )

    schedule()
    for bad in (
        dict(r="other"),
        dict(f="daily"),
        dict(wd=7),
        dict(wd=None),  # weekly needs a weekday
        dict(dom=5),  # and no day of month
        dict(f="monthly", wd=None, dom=29),
        dict(ids=[]),
        dict(ids=list(range(1, 22))),
    ):
        with pytest.raises(IntegrityError):
            schedule(**bad)
    schedule(f="monthly", wd=None, dom=28)
    with owner_engine.begin() as c:
        sid = c.execute(text("SELECT id FROM report_schedules ORDER BY id LIMIT 1")).scalar_one()
        run = "INSERT INTO report_schedule_runs (schedule_id, period_start, period_end, status)"
        c.execute(text(run + " VALUES (:s, '2026-03-02', '2026-03-08', 'sent')"), dict(s=sid))
    with pytest.raises(IntegrityError), owner_engine.begin() as c:  # one run per period
        c.execute(text(run + " VALUES (:s, '2026-03-02', '2026-03-08', 'failed')"), dict(s=sid))
    with pytest.raises(IntegrityError), owner_engine.begin() as c:
        c.execute(text("UPDATE users SET cost_rate_cents = -1 WHERE id = :u"), dict(u=uid))
    with owner_engine.connect() as c:
        for table in ("report_schedules", "report_schedule_runs"):
            granted = {
                p: c.execute(
                    text("SELECT has_table_privilege('psa_app', :t, :p)"), dict(t=table, p=p)
                ).scalar_one()
                for p in ("SELECT", "INSERT", "UPDATE", "DELETE")
            }
            assert granted == {"SELECT": True, "INSERT": True, "UPDATE": True, "DELETE": False}


def test_migration_0035_portal_columns_and_constraints(owner_engine, make_org):
    from sqlalchemy.exc import IntegrityError

    a, b = make_org("Tenant A")["id"], make_org("Tenant B")["id"]
    tid = "11111111-2222-3333-4444-555555555555"
    with owner_engine.begin() as c:
        c.execute(
            text("UPDATE organizations SET entra_tenant_id = :t WHERE id = :o"), dict(t=tid, o=a)
        )
    with pytest.raises(IntegrityError), owner_engine.begin() as c:  # unique, case-insensitively
        c.execute(
            text("UPDATE organizations SET entra_tenant_id = :t WHERE id = :o"),
            dict(t=tid.upper(), o=b),
        )
    with owner_engine.begin() as c:
        for org in (a, b):
            c.execute(
                text(
                    "INSERT INTO contacts (organization_id, name, entra_oid) VALUES (:o, 'C', NULL)"
                ),
                dict(o=org),
            )
        c.execute(
            text("UPDATE contacts SET entra_oid = 'oid-x' WHERE organization_id = :o"), dict(o=a)
        )
    with pytest.raises(IntegrityError), owner_engine.begin() as c:
        c.execute(
            text("UPDATE contacts SET entra_oid = 'oid-x' WHERE organization_id = :o"), dict(o=b)
        )
    with owner_engine.connect() as c:
        checks = {
            r[0]
            for r in c.execute(
                text(
                    "SELECT conname FROM pg_constraint WHERE conrelid = 'attachments'::regclass"
                    " AND contype = 'c'"
                )
            )
        }
        assert {"ck_attachments_source", "ck_attachments_email_has_message"} <= checks
        granted = {
            p: c.execute(
                text("SELECT has_table_privilege('psa_app', 'attachments', :p)"), dict(p=p)
            ).scalar_one()
            for p in ("SELECT", "INSERT", "UPDATE", "DELETE")
        }
        assert granted == {"SELECT": True, "INSERT": True, "UPDATE": False, "DELETE": False}
        for table, col in (("contacts", "entra_oid"), ("organizations", "entra_tenant_id")):
            assert c.execute(
                text("SELECT has_column_privilege('psa_app', :t, :c, 'UPDATE')"),
                dict(t=table, c=col),
            ).scalar_one()


def test_migration_0037_drops_kb_and_downgrade_recreates_it(owner_engine, make_user):
    def kb_state():
        with owner_engine.connect() as c:
            if c.execute(text("SELECT to_regclass('kb_articles')")).scalar_one() is None:
                return None
            idx = c.execute(
                text("SELECT indexname FROM pg_indexes WHERE tablename = 'kb_articles'")
            ).scalars()
            grants = {
                p
                for p in ("SELECT", "INSERT", "UPDATE", "DELETE")
                if c.execute(
                    text("SELECT has_table_privilege('psa_app', 'kb_articles', :p)"), {"p": p}
                ).scalar_one()
            }
            return set(idx), grants

    cfg = Config("alembic.ini")
    assert kb_state() is None
    command.downgrade(cfg, "0036")
    indexes, grants = kb_state()
    assert {"ix_kb_articles_search", "ix_kb_articles_status_visibility"} <= indexes
    assert grants == {"SELECT", "INSERT", "UPDATE"}
    uid = make_user("admin")["id"]
    with owner_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO api_keys (name, prefix, key_hash, user_id, permissions)"
                " VALUES ('k', 'p1', 'h1', :u, ARRAY['kb:read', 'ticket:read', 'kb:write'])"
            ),
            {"u": uid},
        )
    command.upgrade(cfg, "head")
    assert kb_state() is None
    with owner_engine.connect() as c:
        assert c.execute(text("SELECT permissions FROM api_keys")).scalar_one() == ["ticket:read"]


def test_migration_0039_manager_role_and_key_permission_split(owner_engine, make_user):
    def keys():
        with owner_engine.connect() as c:
            return dict(c.execute(text("SELECT name, permissions FROM api_keys")).all())

    cfg = Config("alembic.ini")
    uid = make_user("admin")["id"]
    command.downgrade(cfg, "0038")
    with owner_engine.begin() as c:
        for name, perms in (
            ("fin", ["billing:read", "ticket:read"]),
            ("cfg", ["config:manage"]),
            ("plain", ["ticket:read"]),
        ):
            c.execute(
                text(
                    "INSERT INTO api_keys (name, prefix, key_hash, user_id, permissions)"
                    " VALUES (:n, :n, :n, :u, :p)"
                ),
                {"n": name, "u": uid, "p": perms},
            )
    command.upgrade(cfg, "head")
    assert keys() == {
        "fin": ["billing:read", "invoice:read", "ticket:read"],
        "cfg": ["config:manage", "service:configure"],
        "plain": ["ticket:read"],
    }
    make_user("manager")
    with pytest.raises(RuntimeError, match="manager role"):
        command.downgrade(cfg, "0038")
    with owner_engine.begin() as c:
        c.execute(text("UPDATE users SET role = 'tech' WHERE role = 'manager'"))
    command.downgrade(cfg, "0038")
    assert keys() == {
        "fin": ["billing:read", "ticket:read"],
        "cfg": ["config:manage"],
        "plain": ["ticket:read"],
    }
    with pytest.raises(Exception, match="ck_users_role"):
        make_user("manager", "m2@example.com")
    command.upgrade(cfg, "head")


def test_migration_0040_user_nav_bookmarks(owner_engine, make_user):
    def column():
        with owner_engine.connect() as c:
            return c.execute(
                text(
                    "SELECT data_type FROM information_schema.columns"
                    " WHERE table_name = 'users' AND column_name = 'nav_bookmarks'"
                )
            ).scalar_one_or_none()

    cfg = Config("alembic.ini")
    assert column() == "ARRAY"
    make_user("tech")
    command.downgrade(cfg, "0039")
    assert column() is None
    command.upgrade(cfg, "head")
    assert column() == "ARRAY"
    with owner_engine.connect() as c:
        assert c.execute(text("SELECT nav_bookmarks FROM users")).scalar_one() is None


def test_migration_0042_accounting_mailbox_columns(owner_engine):
    with owner_engine.connect() as c:
        cols = {
            (r[0], r[1])
            for r in c.execute(
                text(
                    "SELECT table_name, column_name FROM information_schema.columns WHERE"
                    " (table_name='settings' AND column_name='accounting_mailbox') OR"
                    " (table_name='mailbox_status' AND column_name IN"
                    " ('last_send_error','last_send_error_at'))"
                )
            )
        }
    assert cols == {
        ("settings", "accounting_mailbox"),
        ("mailbox_status", "last_send_error"),
        ("mailbox_status", "last_send_error_at"),
    }


def test_migration_0043_onboarding_tokens(owner_engine, make_user):
    def state():
        with owner_engine.connect() as c:
            exists = c.execute(text("SELECT to_regclass('onboarding_tokens')")).scalar_one()
            if exists is None:
                return None
            return {
                p
                for p in ("SELECT", "INSERT", "UPDATE", "DELETE")
                if c.execute(
                    text("SELECT has_table_privilege('psa_app', 'onboarding_tokens', :p)"),
                    {"p": p},
                ).scalar_one()
            }

    cfg = Config("alembic.ini")
    assert state() == {"SELECT", "INSERT", "DELETE"}  # never edited in place
    command.downgrade(cfg, "0042")
    assert state() is None
    command.upgrade(cfg, "head")
    uid = make_user("admin")["id"]
    insert = text(
        "INSERT INTO onboarding_tokens (user_id, token_ciphertext, expires_at)"
        " VALUES (:u, 'ct', now() + interval '1 hour')"
    )
    with owner_engine.begin() as c:
        c.execute(insert, {"u": uid})
    with pytest.raises(Exception, match="uq_onboarding_tokens_user"):
        with owner_engine.begin() as c:
            c.execute(insert, {"u": uid})


def test_migration_0044_support_contact_columns(owner_engine):
    def cols():
        with owner_engine.connect() as c:
            return {
                r[0]
                for r in c.execute(
                    text(
                        "SELECT column_name FROM information_schema.columns WHERE"
                        " table_name='settings' AND column_name IN"
                        " ('support_email','support_phone')"
                    )
                )
            }

    cfg = Config("alembic.ini")
    assert cols() == {"support_email", "support_phone"}
    command.downgrade(cfg, "0043")
    assert cols() == set()
    command.upgrade(cfg, "head")
    assert cols() == {"support_email", "support_phone"}


def test_migration_0050_ticket_rmm_runs_rls_grants_and_round_trip(owner_engine):
    def state():
        with owner_engine.connect() as c:
            rls = c.execute(
                text(
                    "SELECT relrowsecurity, relforcerowsecurity FROM pg_class"
                    " WHERE relname = 'ticket_rmm_runs'"
                )
            ).one_or_none()
            if rls is None:
                return None
            grants = {
                r[0]
                for r in c.execute(
                    text(
                        "SELECT privilege_type FROM information_schema.role_table_grants"
                        " WHERE table_name = 'ticket_rmm_runs' AND grantee = 'psa_app'"
                    )
                )
            }
            return tuple(rls), grants

    cfg = Config("alembic.ini")
    assert state() == ((True, True), {"SELECT", "INSERT", "UPDATE"})  # never deleted
    command.downgrade(cfg, "0049")
    assert state() is None
    command.upgrade(cfg, "head")
    assert state() == ((True, True), {"SELECT", "INSERT", "UPDATE"})


def test_migration_0051_removes_ninjaone_and_round_trips(owner_engine):
    from sqlalchemy.exc import IntegrityError

    cfg = Config("alembic.ini")
    command.downgrade(cfg, "0050")
    dependents = ("asset_sources", "integration_client_maps", "sync_runs", "rmm_alerts")
    with owner_engine.begin() as c:
        org = c.execute(
            text("INSERT INTO organizations (name) VALUES ('Mig51') RETURNING id")
        ).scalar_one()
        for kind in ("ninjaone", "rmm"):
            iid = c.execute(
                text(
                    "INSERT INTO integrations (kind, name, base_url)"
                    " VALUES (:k, :n, 'https://x') RETURNING id"
                ),
                {"k": kind, "n": f"{kind}-mig51"},
            ).scalar_one()
            aid = c.execute(
                text(
                    "INSERT INTO assets (organization_id, kind, name)"
                    " VALUES (:o, 'computer', :n) RETURNING id"
                ),
                {"o": org, "n": f"dev-{kind}"},
            ).scalar_one()
            p = {"o": org, "i": iid, "a": aid}
            c.execute(
                text(
                    "INSERT INTO asset_sources (asset_id, organization_id, integration_id,"
                    " external_id, data, data_hash)"
                    " VALUES (:a, :o, :i, 'e1', '{}'::jsonb, 'h')"
                ),
                p,
            )
            c.execute(
                text(
                    "INSERT INTO integration_client_maps (integration_id, external_id,"
                    " external_name, psa_organization_id) VALUES (:i, 'c1', 'C1', :o)"
                ),
                p,
            )
            c.execute(text("INSERT INTO sync_runs (integration_id) VALUES (:i)"), p)
            c.execute(
                text(
                    "INSERT INTO rmm_alerts (organization_id, integration_id, external_id,"
                    " condition_key, device_external_id, asset_id, severity, message)"
                    " VALUES (:o, :i, 'x1', 'k1', 'd1', :a, 'MINOR', 'm')"
                ),
                p,
            )
    command.upgrade(cfg, "head")
    with owner_engine.connect() as c:
        kinds = c.execute(text("SELECT kind FROM integrations")).scalars().all()
        assert "ninjaone" not in kinds and "rmm" in kinds
        for table in dependents:
            by_kind = dict(
                c.execute(
                    text(
                        f"SELECT i.kind, count(*) FROM {table} t"
                        " JOIN integrations i ON i.id = t.integration_id GROUP BY i.kind"
                    )
                ).all()
            )
            assert by_kind == {"rmm": 1}, table
        retired = dict(
            c.execute(
                text("SELECT name, retired_at IS NOT NULL FROM assets WHERE organization_id = :o"),
                {"o": org},
            ).all()
        )
        assert retired == {"dev-ninjaone": True, "dev-rmm": False}
    with pytest.raises(IntegrityError), owner_engine.begin() as c:
        c.execute(
            text("INSERT INTO integrations (kind, name, base_url) VALUES ('ninjaone','n2','u')")
        )
    command.downgrade(cfg, "0050")
    with owner_engine.begin() as c:
        c.execute(
            text("INSERT INTO integrations (kind, name, base_url) VALUES ('ninjaone','n3','u')")
        )
        c.execute(text("DELETE FROM integrations WHERE kind = 'ninjaone'"))
    command.upgrade(cfg, "head")
