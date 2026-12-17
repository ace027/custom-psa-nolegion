"""Search hits carry client / assignee / device context and a cap flag, without per-hit queries."""

from sqlalchemy import text


def _hits(admin, q, kind):
    return [
        h for h in admin.get("/api/v1/search", params={"q": q}).json()["hits"] if h["kind"] == kind
    ]


def test_odd_digit_queries_return_200_not_500(admin, org_ctx):
    for q in ("²²", "#³", "9" * 25, "#" + "9" * 25):
        r = admin.get("/api/v1/search", params={"q": q})
        assert r.status_code == 200, q


def test_ticket_hits_carry_client_assignee_and_status(admin, org_ctx, make_ticket):
    make_ticket(subject="Zonk assigned", assignee_id=admin.user["id"])
    make_ticket(subject="Zonk loose")
    by_title = {h["title"].split(" ", 1)[1]: h for h in _hits(admin, "zonk", "ticket")}
    assigned, loose = by_title["Zonk assigned"], by_title["Zonk loose"]
    assert assigned["client_name"] == "Acme Corp"
    assert assigned["assignee_name"] == "admin user"
    assert assigned["status"]
    assert loose["client_name"] == "Acme Corp" and loose["assignee_name"] is None


def test_contact_and_device_hits_have_client_name(admin, org_ctx, owner_engine):
    with owner_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO assets (organization_id, kind, name) VALUES (:o, 'server', 'Quokka')"
            ),
            {"o": org_ctx["org"]},
        )
    contact = _hits(admin, "pat custo", "contact")
    assert contact and contact[0]["client_name"] == "Acme Corp"
    device = _hits(admin, "quokka", "asset")
    assert device[0]["client_name"] == "Acme Corp" and device[0]["detail"] == "server"
    assert _hits(admin, "quokka", "organization") == []


def test_capped_flag_true_only_when_per_kind_rows_returned(admin, org_ctx, make_ticket):
    for i in range(7):
        make_ticket(subject=f"Flood {i}")
    out = admin.get("/api/v1/search", params={"q": "flood"}).json()
    assert out["capped"]["ticket"] is True and len(out["hits"]) == 6
    assert admin.get("/api/v1/search", params={"q": "acme"}).json()["capped"]["ticket"] is False


def test_capped_flag_false_with_exactly_per_kind_matches(admin, org_ctx, make_ticket):
    for i in range(6):
        make_ticket(subject=f"Exact {i}")
    out = admin.get("/api/v1/search", params={"q": "exact"}).json()
    assert out["capped"]["ticket"] is False and len(out["hits"]) == 6
