"""Demo/dev seed data. Idempotent: does nothing if any organization already exists.

    python -m app.seed

NEVER run against production: it creates users with known example.com addresses.
"""

from sqlalchemy import func, select

from app import audit, billing
from app import db as dbmod
from app import repositories as repo
from app import ticket_services as tsvc
from app.config import get_settings
from app.deps import Ctx
from app.models import (
    Contact,
    Organization,
    Priority,
    Site,
    Ticket,
    User,
    WorkType,
)
from app.scope import Scope

USERS = [
    ("admin@example.com", "Ada Admin", "admin"),
    ("tech@example.com", "Terry Tech", "tech"),
    ("billing@example.com", "Bo Billing", "billing"),
    ("readonly@example.com", "Riley ReadOnly", "read_only"),
]

ORGS = [
    {
        "name": "Contoso Dental",
        "billing_address": "100 Main St, Springfield",
        "sites": [("Main Office", "100 Main St", "Springfield", "IL", "62701")],
        "contacts": [
            ("Dana Contoso", "dana@contoso-dental.example.com", "Owner", True, True),
            ("Sam Frontdesk", "sam@contoso-dental.example.com", "Office Manager", False, False),
        ],
    },
    {
        "name": "Fabrikam Engineering",
        "billing_address": "42 Industrial Way, Shelbyville",
        "sites": [
            ("HQ", "42 Industrial Way", "Shelbyville", "IL", "62565"),
            ("Field Office", "7 River Rd", "Shelbyville", "IL", "62565"),
        ],
        "contacts": [("Frank Fabrikam", "frank@fabrikam.example.com", "Principal", True, True)],
    },
    {
        "name": "Northwind Legal",
        "billing_address": None,
        "sites": [("Downtown", "1 Court Sq", "Capital City", "IL", "62702")],
        "contacts": [("Nora Northwind", "nora@northwind.example.com", "Partner", True, False)],
    },
]


TICKETS = [
    # (org name, contact email, subject, priority, assignee email, status, customer note)
    (
        "Contoso Dental",
        "dana@contoso-dental.example.com",
        "Front desk printer offline",
        "High",
        "tech@example.com",
        "open",
        "Rebooted the print spooler; testing.",
    ),
    (
        "Contoso Dental",
        "sam@contoso-dental.example.com",
        "New hire needs M365 mailbox",
        "Normal",
        None,
        "new",
        None,
    ),
    (
        "Fabrikam Engineering",
        "frank@fabrikam.example.com",
        "VPN drops every hour",
        "Urgent",
        "tech@example.com",
        "waiting_on_customer",
        "Can you send the VPN client log?",
    ),
    (
        "Northwind Legal",
        "nora@northwind.example.com",
        "Suspicious sign-in alert",
        "Urgent",
        None,
        "new",
        None,
    ),
]


def seed_tickets(db) -> None:
    if db.execute(select(func.count()).select_from(Ticket)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    if admin is None:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    priorities = {p.name: p.id for p in repo.list_lookup(db, Priority, False)}
    work_type = next(w for w in repo.list_lookup(db, WorkType, False) if w.name == "Remote")
    orgs = {o.name: o for o in db.execute(select(Organization)).scalars()}
    for org_name, email, subject, priority, assignee, status, note in TICKETS:
        org = orgs[org_name]
        contact = repo.contacts_by_email(db, email)[0]
        assignee_user = repo.get_user_by_email(db, assignee) if assignee else None
        ticket = tsvc.create_ticket(
            ctx,
            {
                "organization_id": org.id,
                "contact_id": contact.id,
                "subject": subject,
                "priority_id": priorities[priority],
                "assignee_id": assignee_user.id if assignee_user else None,
                "description": f"{subject}. Reported by {contact.name}.",
            },
        )
        if note:
            tsvc.add_note(ctx, ticket.id, note, "customer")
        if status != "new" and ticket.status != status:
            tsvc.update_ticket(ctx, ticket.id, {"status": status})
        if assignee_user:
            tech_ctx = Ctx(db=db, user=assignee_user, scope=Scope.all())
            tsvc.add_time(
                tech_ctx,
                ticket.id,
                {
                    "work_type_id": work_type.id,
                    "minutes": 20,
                    "billable": True,
                    "note": "Initial triage",
                },
            )
    # one email from an unknown sender awaiting triage
    tsvc.create_ticket(
        ctx,
        {
            "organization_id": None,
            "subject": "Do you offer web hosting?",
            "description": "Hi, are you able to host our website?",
        },
        source="email",
        requester_email="lead@unknown-company.example.com",
    )


def seed_billing(db) -> None:
    """Demo rates, agreements and a product sale so a billing run has something to show."""
    from datetime import date, timedelta

    from app.models import Agreement, Settings

    if db.execute(select(func.count()).select_from(Agreement)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    if admin is None:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    settings = db.get(Settings, 1)
    settings.company_name = settings.company_name or "Example MSP LLC"
    settings.company_address = (
        settings.company_address or "100 Technology Dr\nSpringfield, IL 62701"
    )
    settings.invoice_footer = (
        settings.invoice_footer or "Thank you for your business. Pay by ACH or check."
    )
    rates = {"Remote": (15000, False), "Onsite": (20000, True), "After hours": (22500, False)}
    for wt in repo.list_lookup(db, WorkType, False):
        if wt.name in rates:
            wt.rate_cents, wt.taxable = rates[wt.name]
    db.flush()
    orgs = {o.name: o for o in db.execute(select(Organization)).scalars()}
    orgs["Contoso Dental"].tax_rate_bp = 825
    orgs["Contoso Dental"].payment_terms_days = 15
    plan = [
        ("Contoso Dental", "Managed Services", "per_user", 1200, 12, True),
        ("Fabrikam Engineering", "Endpoint Management", "per_device", 800, 30, False),
        ("Northwind Legal", "Security Retainer", "flat", 150000, 1, False),
    ]
    for org_name, name, kind, price, qty, taxable in plan:
        billing.create_agreement(
            ctx,
            {
                "organization_id": orgs[org_name].id,
                "name": name,
                "type": kind,
                "unit_price_cents": price,
                "quantity": qty,
                "taxable": taxable,
                # from last month, when the demo billing history (seed_invoices) starts
                "start_date": (date.today().replace(day=1) - timedelta(days=1)).replace(day=1),
                "end_date": None,
                "notes": None,
            },
        )
    billing.create_agreement(
        ctx,
        {
            "organization_id": orgs["Northwind Legal"].id,
            "name": "Support block",
            "type": "block",
            "unit_price_cents": 100000,
            "quantity": 1,
            "block_minutes": 600,
            "taxable": False,
            "start_date": date.today().replace(day=1),
            "end_date": None,
            "notes": None,
        },
    )
    laptop = billing.create_product(
        ctx,
        {
            "sku": "LAP-14",
            "name": "Laptop 14in (business)",
            "description": None,
            "unit_price_cents": 89900,
            "cost_cents": 72000,
            "taxable": True,
        },
    )
    billing.create_charge(
        ctx,
        {
            "organization_id": orgs["Fabrikam Engineering"].id,
            "product_id": laptop.id,
            "quantity": 2,
        },
    )


def seed_invoices(db) -> None:
    """Demo billing history so the finance pages have something to show: last month's run
    finalized 40 days ago (overdue), one invoice paid, one part-paid, a credit memo, and this
    month's run left as a draft. Uses the app's own billing code; no amounts are set here
    except the payment and credit amounts."""
    from datetime import timedelta

    from app import credits, payments
    from app.models import BillingRun

    if db.execute(select(func.count()).select_from(BillingRun)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    if admin is None:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    t = billing.today(ctx)
    last = (t.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    run = billing.create_run(ctx, last)
    billing.review_run(ctx, run.id)
    billing.finalize_run(ctx, run.id, t - timedelta(days=40))
    invoices = {
        i.organization.name: i
        for i in billing.run_invoices(ctx.db, ctx.scope, run.id, include_void=False)
    }
    if (inv := invoices.get("Fabrikam Engineering")) is not None:
        payments.create_payment(
            ctx,
            {
                "organization_id": inv.organization_id,
                "amount_cents": inv.total_cents,
                "received_on": t - timedelta(days=12),
                "method": "ach",
                "reference": "ACH 55102",
                "applications": [{"invoice_id": inv.id, "amount_cents": inv.total_cents}],
            },
        )
    if (inv := invoices.get("Northwind Legal")) is not None:
        part = inv.total_cents // 2
        payments.create_payment(
            ctx,
            {
                "organization_id": inv.organization_id,
                "amount_cents": part,
                "received_on": t - timedelta(days=5),
                "method": "check",
                "reference": "Check 1042",
                "applications": [{"invoice_id": inv.id, "amount_cents": part}],
            },
        )
    if (inv := invoices.get("Contoso Dental")) is not None:
        credits.create_memo(
            ctx,
            {
                "organization_id": inv.organization_id,
                "reason": "Service credit for the email outage",
                "invoice_id": inv.id,
                "lines": [
                    {
                        "description": "Service credit: email outage",
                        "quantity": 1,
                        "unit_price_cents": 5000,
                        "taxable": False,
                    }
                ],
                "applications": [{"invoice_id": inv.id, "amount_cents": 5000}],
            },
        )
    billing.create_run(ctx, t.strftime("%Y-%m"))


def seed_assets(db) -> None:
    """A handful of demo devices (not from any vendor) so the warranty views have something to
    show before NinjaOne/Hudu are connected."""
    from datetime import date, timedelta

    from app.models import Asset

    if db.execute(select(func.count()).select_from(Asset)).scalar_one():
        return
    org = db.execute(select(Organization).where(Organization.name == "Contoso Dental")).scalar()
    if org is None:
        return
    today = date.today()
    demo = [
        ("FRONTDESK-01", "computer", "Dell", "OptiPlex 3080", "DEMO0001", -40),
        ("CHAIRSIDE-02", "computer", "HP", "EliteDesk 800", "DEMO0002", 25),
        ("DOC-LAPTOP", "computer", "Lenovo", "ThinkPad T14", "DEMO0003", 70),
        ("DC01", "server", "Dell", "PowerEdge T350", "DEMO0004", 400),
        ("CORE-SWITCH", "network", "Cisco", "Catalyst 1000", "DEMO0005", None),
    ]
    for name, kind, make, model, serial, days in demo:
        db.add(
            Asset(
                organization_id=org.id,
                kind=kind,
                name=name,
                manufacturer=make,
                model=model,
                serial=serial,
                serial_norm=serial,
                warranty_end=today + timedelta(days=days) if days is not None else None,
            )
        )
    db.flush()


def seed_projects(db) -> None:
    """One approved fixed-fee project and one approved T&M project with 5 h of Remote time."""
    from app import projects
    from app.models import Project

    if db.execute(select(func.count()).select_from(Project)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    tech = repo.get_user_by_email(db, "tech@example.com")
    orgs = {o.name: o for o in db.execute(select(Organization)).scalars()}
    if admin is None or tech is None or "Contoso Dental" not in orgs:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    tech_ctx = Ctx(db=db, user=tech, scope=Scope.all())
    remote = next(w for w in repo.list_lookup(db, WorkType, False) if w.name == "Remote")

    fixed = projects.create_project(
        ctx,
        {
            "organization_id": orgs["Contoso Dental"].id,
            "name": "Office network refresh",
            "description": "Replace the switch and Wi-Fi at the main office. Fixed fee.",
            "billing_mode": "fixed_fee",
            "fixed_fee_cents": 250000,
            "taxable": False,
        },
    )
    plan = projects.add_phase(ctx, fixed.id, {"name": "Plan"})
    build = projects.add_phase(ctx, fixed.id, {"name": "Build"})
    survey = projects.add_task(
        ctx, fixed.id, {"title": "Site survey", "phase_id": plan.id, "estimate_minutes": 120}
    )
    order = projects.add_task(
        ctx, fixed.id, {"title": "Order equipment", "phase_id": plan.id, "estimate_minutes": 60}
    )
    install = projects.add_task(
        ctx,
        fixed.id,
        {
            "title": "Install switch and access points",
            "phase_id": build.id,
            "assignee_id": tech.id,
            "estimate_minutes": 240,
        },
    )
    projects.add_task(
        ctx, fixed.id, {"title": "Test and hand over", "phase_id": build.id, "estimate_minutes": 60}
    )
    projects.add_dependency(ctx, install.id, survey.id, fixed.id)
    projects.add_dependency(ctx, install.id, order.id, fixed.id)
    projects.approve(ctx, fixed.id)

    tm = projects.create_project(
        ctx,
        {
            "organization_id": orgs["Fabrikam Engineering"].id,
            "name": "Microsoft 365 migration",
            "description": "Move mailboxes to Microsoft 365. Time and materials, capped.",
            "billing_mode": "tm",
            "budget_cents": 100000,
            "taxable": False,
        },
    )
    tasks = [
        projects.add_task(
            ctx, tm.id, {"title": title, "assignee_id": tech.id, "estimate_minutes": est}
        )
        for title, est in [
            ("Prepare tenant and domains", 120),
            ("Migrate mailboxes", 240),
            ("Cut over and train staff", 120),
        ]
    ]
    projects.add_dependency(ctx, tasks[1].id, tasks[0].id, tm.id)
    projects.approve(ctx, tm.id)
    for task, minutes in zip(tasks, (120, 120, 60), strict=True):
        tsvc.add_time(
            tech_ctx,
            task.ticket_id,
            {
                "work_type_id": remote.id,
                "minutes": minutes,
                "billable": True,
                "note": "Project work",
            },
        )


def seed_sales(db) -> None:
    """Demo sales and procurement records so those pages have something to show: rate card
    rates and a default markup (only while still at the 0 defaults), leads, an open
    opportunity, a converted prospect with a completed survey and a draft quote, a vendor and a
    draft purchase order. Prices come from the app's own quoting code. Nothing is ordered,
    sent or billed."""
    from datetime import datetime, time, timedelta

    from app import crm, procurement, quoting
    from app.crm_schemas import LeadConvert, LeadIn, OpportunityIn
    from app.models import Opportunity
    from app.procurement_schemas import MarkupRuleIn, PurchaseOrderIn, VendorIn
    from app.quote_schemas import QuoteCreate, SurveySave

    if db.execute(select(func.count()).select_from(Opportunity)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    tech = repo.get_user_by_email(db, "tech@example.com")
    if admin is None:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    t = billing.today(ctx)
    orgs = {o.name: o for o in db.execute(select(Organization)).scalars()}

    qs = quoting.get_quote_settings(ctx)
    if not any((qs.per_user_rate_cents, qs.workstation_rate_cents, qs.server_rate_cents)):
        quoting.update_quote_settings(
            ctx,
            {
                "per_user_rate_cents": 9500,
                "workstation_rate_cents": 2500,
                "server_rate_cents": 15000,
                "network_rate_cents": 2000,
                "other_rate_cents": 1000,
            },
        )
    settings_row = repo.get_settings_row(db)
    if not settings_row.default_markup_bp:
        settings_row.default_markup_bp = 1500
    procurement.create_markup_rule(
        ctx, MarkupRuleIn(category="hardware", markup_bp=2000).model_dump()
    )

    crm.create_lead(
        ctx,
        LeadIn(
            name="Priya Shah",
            company="Shah Accounting",
            email="priya@shah.example",
            source="Referral",
            status="contacted",
        ).model_dump(),
    )
    lead = crm.create_lead(
        ctx,
        LeadIn(
            name="Marco Ruiz",
            company="Ruiz Logistics",
            email="marco@ruiz.example",
            phone="555-0142",
            source="Website",
            status="qualified",
        ).model_dump(),
    )
    opp = crm.convert_lead(
        ctx,
        lead.id,
        LeadConvert(monthly_cents=200000, expected_close_date=t + timedelta(days=30)).model_dump(),
    )
    if (contoso := orgs.get("Contoso Dental")) is not None:
        crm.create_opportunity(
            ctx,
            OpportunityIn(
                organization_id=contoso.id,
                name="Second office onboarding",
                monthly_cents=180000,
                expected_close_date=t + timedelta(days=45),
            ).model_dump(),
        )

    visited = datetime.combine(t - timedelta(days=2), time(10, 0))
    tech_id = tech.id if tech else None
    survey = quoting.create_survey(
        ctx, opp.organization_id, {"scheduled_for": visited, "tech_id": tech_id}
    )
    quoting.save_survey(
        ctx,
        survey.id,
        SurveySave(
            user_count=14,
            site_count=1,
            scheduled_for=visited,
            tech_id=tech_id,
            notes="Main warehouse office; one rack in the back room.",
            devices=[
                *[
                    {
                        "device_class": "workstation",
                        "label": f"WS-{n:02d}",
                        "make_model": "Dell OptiPlex 7010",
                        # two older machines are out of warranty; the rest are covered
                        "warranty_end": t + timedelta(days=-90 if n > 10 else 420),
                    }
                    for n in range(1, 13)
                ],
                {
                    "device_class": "server",
                    "label": "File server",
                    "make_model": "Dell T150",
                    "warranty_end": t + timedelta(days=300),
                },
                {
                    "device_class": "network",
                    "label": "Firewall",
                    "make_model": "FortiGate 40F",
                    "warranty_end": t + timedelta(days=500),
                },
            ],
            apps=[{"name": "Freight dispatch", "vendor": "RouteCo", "legacy": True}],
        ).model_dump(),
    )
    quoting.complete_survey(ctx, survey.id)
    quote = quoting.create_quote(ctx, survey.id, QuoteCreate().model_dump())
    crm.link_quote(ctx, opp.id, quote.id)

    vendor = procurement.create_vendor(
        ctx,
        VendorIn(
            name="Northline Distribution",
            account_number="NL-20417",
            email="orders@northline.example",
        ).model_dump(),
    )
    procurement.create_po(
        ctx,
        PurchaseOrderIn(
            vendor_id=vendor.id,
            organization_id=contoso.id if contoso else None,
            expected_on=t + timedelta(days=7),
            lines=[
                {
                    "description": "Business laptop 14in",
                    "quantity": 2,
                    "unit_cost_cents": 98000,
                    "serialised": True,
                },
                {"description": "USB-C dock", "quantity": 2, "unit_cost_cents": 16500},
            ],
        ).model_dump(),
    )


def seed_admin(db) -> None:
    """Demo admin records so the admin pages have something to show: cost rates for the demo
    staff, a weekly SLA report schedule, a webhook and an automation rule (both switched off, so
    nothing is sent), and one read-only API key whose secret is thrown away."""
    from app import api_keys, automation, report_schedules
    from app.models import ReportSchedule, WebhookEndpoint

    if db.execute(select(func.count()).select_from(ReportSchedule)).scalar_one():
        return
    admin = repo.get_user_by_email(db, "admin@example.com")
    if admin is None:
        return
    ctx = Ctx(db=db, user=admin, scope=Scope.all())
    rates = {"admin@example.com": 6000, "tech@example.com": 4500, "billing@example.com": 3800}
    for email, cents in rates.items():
        user = repo.get_user_by_email(db, email)
        if user is not None and user.cost_rate_cents is None:
            user.cost_rate_cents = cents
    report_schedules.create_schedule(
        ctx,
        {
            "name": "Weekly SLA",
            "report": "sla",
            "frequency": "weekly",
            "weekday": 0,
            "recipient_user_ids": [admin.id],
            "active": True,
        },
    )
    # Inserted directly: the app's URL check resolves the host, and this demo address must not.
    hook = WebhookEndpoint(
        name="Teams alerts",
        kind="teams",
        url="https://hooks.example.invalid/psa",
        secret="demo-" + "0" * 32,
        events=["ticket.sla_breached", "rmm_alert.opened"],
        enabled=False,
        created_by_id=admin.id,
    )
    db.add(hook)
    db.flush()
    automation.create(
        ctx,
        {
            "name": "Escalate critical alerts",
            "trigger": "rmm_alert.opened",
            "enabled": False,
            "conditions": [{"field": "alert_severity", "op": "eq", "value": "CRITICAL"}],
            "actions": [{"type": "escalate"}],
            "position": 0,
        },
    )
    api_keys.create(ctx, "Monitoring script", ["ticket:read"], expires_in_days=365)


def run() -> None:
    if get_settings().is_production:
        raise SystemExit("Refusing to seed demo data in production")
    with dbmod.new_session() as db:
        dbmod.set_org_scope(db, "all")
        if db.execute(select(func.count()).select_from(Organization)).scalar_one():
            print("Organizations already exist; skipping organizations and users.")
            seed_tickets(db)
            seed_billing(db)
            seed_assets(db)
            seed_projects(db)
            seed_invoices(db)
            seed_sales(db)
            seed_admin(db)
            db.commit()
            return
        for email, name, role in USERS:
            if db.execute(select(User).where(func.lower(User.email) == email)).first() is None:
                user = User(email=email, display_name=name, role=role)
                db.add(user)
                db.flush()
                audit.record(
                    db, None, "user.create", user, after=audit.snapshot(user), detail={"seed": True}
                )
        for spec in ORGS:
            org = Organization(name=spec["name"], billing_address=spec["billing_address"])
            db.add(org)
            db.flush()
            audit.record(
                db,
                None,
                "organization.create",
                org,
                after=audit.snapshot(org),
                organization_id=org.id,
                detail={"seed": True},
            )
            first_site = None
            for name, line1, city, state, zip_ in spec["sites"]:
                site = Site(
                    organization_id=org.id,
                    name=name,
                    address_line1=line1,
                    city=city,
                    state=state,
                    postal_code=zip_,
                )
                db.add(site)
                db.flush()
                first_site = first_site or site
                audit.record(
                    db,
                    None,
                    "site.create",
                    site,
                    after=audit.snapshot(site),
                    organization_id=org.id,
                    detail={"seed": True},
                )
            for name, email, title, primary, billing in spec["contacts"]:
                contact = Contact(
                    organization_id=org.id,
                    site_id=first_site.id,
                    name=name,
                    email=email,
                    title=title,
                    is_primary=primary,
                    is_billing_contact=billing,
                )
                db.add(contact)
                db.flush()
                audit.record(
                    db,
                    None,
                    "contact.create",
                    contact,
                    after=audit.snapshot(contact),
                    organization_id=org.id,
                    detail={"seed": True},
                )
        seed_tickets(db)
        seed_billing(db)
        seed_assets(db)
        seed_projects(db)
        seed_invoices(db)
        seed_sales(db)
        seed_admin(db)
        db.commit()
        print(
            f"Seeded {len(USERS)} users, {len(ORGS)} organizations, demo tickets, billing, "
            "devices and projects."
        )


if __name__ == "__main__":
    run()
