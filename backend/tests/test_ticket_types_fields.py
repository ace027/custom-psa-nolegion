"""Parity phase 1C: ticket types and custom fields."""

import pytest
from sqlalchemy import text

from tests.test_portal import (  # noqa: F401  (fixtures)
    add_contact,
    link_emails,
    portal_on,
    sign_in,
    two_clients,
)


@pytest.fixture
def ttype(admin):
    r = admin.post("/api/v1/ticket-types", json={"name": "New hire"})
    assert r.status_code == 201, r.text
    return r.json()


def add_field(admin, type_id, **kw):
    body = {"name": "Field", "field_type": "text", **kw}
    r = admin.post(f"/api/v1/ticket-types/{type_id}/fields", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_type_lifecycle_audit_and_unique_name(admin, ttype):
    assert admin.post("/api/v1/ticket-types", json={"name": "new HIRE"}).status_code == 409
    assert (
        admin.patch(f"/api/v1/ticket-types/{ttype['id']}", json={"name": "Onboarding"}).status_code
        == 200
    )
    assert admin.post(f"/api/v1/ticket-types/{ttype['id']}/archive").status_code == 200
    names = [t["name"] for t in admin.get("/api/v1/ticket-types").json()]
    assert "Onboarding" not in names
    assert any(
        t["name"] == "Onboarding"
        for t in admin.get("/api/v1/ticket-types", params={"include_archived": True}).json()
    )


def test_field_definition_rules(admin, ttype):
    tid = ttype["id"]
    f = add_field(admin, tid, name="Start date", field_type="date", required=True)
    assert f["position"] > 0 and f["options"] is None
    # duplicate active name (case-insensitive)
    r = admin.post(
        f"/api/v1/ticket-types/{tid}/fields", json={"name": "start DATE", "field_type": "text"}
    )
    assert r.status_code == 409
    # dropdown needs options; others forbid them
    bad = {"name": "Laptop", "field_type": "dropdown"}
    assert admin.post(f"/api/v1/ticket-types/{tid}/fields", json=bad).status_code == 409
    dup = {**bad, "options": ["a", "A"]}
    assert admin.post(f"/api/v1/ticket-types/{tid}/fields", json=dup).status_code == 409
    not_dd = {"name": "Note", "field_type": "text", "options": ["x"]}
    assert admin.post(f"/api/v1/ticket-types/{tid}/fields", json=not_dd).status_code == 409
    assert (
        admin.post(
            f"/api/v1/ticket-types/{tid}/fields", json={"name": "X", "field_type": "bogus"}
        ).status_code
        == 422
    )
    assert admin.post("/api/v1/ticket-types/99999/fields", json=bad).status_code == 404
    # type is immutable; options editable on dropdown only
    dd = add_field(admin, tid, name="Laptop", field_type="dropdown", options=["Dell", "HP"])
    p = admin.patch(f"/api/v1/custom-fields/{dd['id']}", json={"options": ["Dell", "HP", "Lenovo"]})
    assert p.status_code == 200 and p.json()["options"] == ["Dell", "HP", "Lenovo"]
    assert (
        admin.patch(f"/api/v1/custom-fields/{f['id']}", json={"options": ["x"]}).status_code == 409
    )
    assert (
        admin.patch(f"/api/v1/custom-fields/{f['id']}", json={"field_type": "text"}).json()[
            "field_type"
        ]
        == "date"
    )
    # archive / unarchive and listing
    assert admin.post(f"/api/v1/custom-fields/{dd['id']}/archive").status_code == 200
    assert [x["name"] for x in admin.get(f"/api/v1/ticket-types/{tid}/fields").json()] == [
        "Start date"
    ]
    assert len(admin.get(f"/api/v1/ticket-types/{tid}/fields?include_archived=true").json()) == 2
    assert admin.post(f"/api/v1/custom-fields/{dd['id']}/unarchive").status_code == 200
    assert admin.get("/api/v1/ticket-types/99999/fields").status_code == 404


def test_values_validated_per_type(admin, ttype, make_ticket):
    tid = ttype["id"]
    fs = {
        k: add_field(
            admin, tid, name=k, field_type=k, options=["Dell", "HP"] if k == "dropdown" else None
        )
        for k in ("text", "number", "date", "dropdown", "checkbox")
    }
    t = make_ticket(type_id=tid)
    assert t["type_name"] == "New hire" and t["custom_values"] == {}

    def put(**vals):
        body = {"custom_values": {str(fs[k]["id"]): v for k, v in vals.items()}}
        return admin.patch(f"/api/v1/tickets/{t['id']}", json=body)

    ok = put(text=" hello ", number=3.5, date="2026-03-04", dropdown="HP", checkbox=True)
    assert ok.status_code == 200, ok.text
    cv = ok.json()["custom_values"]
    assert cv[str(fs["text"]["id"])] == "hello" and cv[str(fs["number"]["id"])] == 3.5
    for bad in (
        {"number": "3"},
        {"number": True},
        {"date": "03/04/2026"},
        {"date": "2026-02-30"},
        {"dropdown": "Acer"},
        {"checkbox": "yes"},
        {"text": 5},
        {"text": "x" * 2001},
    ):
        assert put(**bad).status_code == 409, bad
    # unknown field id
    assert (
        admin.patch(
            f"/api/v1/tickets/{t['id']}", json={"custom_values": {"99999": "x"}}
        ).status_code
        == 409
    )
    # blank / null clears
    cleared = put(text="", number=None)
    cv = cleared.json()["custom_values"]
    assert str(fs["text"]["id"]) not in cv and str(fs["number"]["id"]) not in cv
    assert str(fs["date"]["id"]) in cv  # untouched
    # the per-ticket view lists definitions with values
    view = admin.get(f"/api/v1/tickets/{t['id']}/custom-fields").json()
    assert [v["name"] for v in view] == ["text", "number", "date", "dropdown", "checkbox"]
    assert next(v for v in view if v["name"] == "date")["value"] == "2026-03-04"


def test_required_fields_are_enforced_on_create_and_type_change(admin, ttype, make_ticket):
    tid = ttype["id"]
    req = add_field(admin, tid, name="Manager", required=True)
    box = add_field(admin, tid, name="Approved", field_type="checkbox", required=True)
    # create with the type but without the required values
    org = admin.post("/api/v1/organizations", json={"name": "Req Co"}).json()["id"]
    r = admin.post("/api/v1/tickets", json={"organization_id": org, "subject": "S", "type_id": tid})
    assert r.status_code == 409 and "Manager" in r.json()["detail"]
    r = admin.post(
        "/api/v1/tickets",
        json={
            "organization_id": org,
            "subject": "S",
            "type_id": tid,
            "custom_values": {str(req["id"]): "Sam", str(box["id"]): False},
        },
    )
    assert r.status_code == 409 and "Approved" in r.json()["detail"]
    ok = admin.post(
        "/api/v1/tickets",
        json={
            "organization_id": org,
            "subject": "S",
            "type_id": tid,
            "custom_values": {str(req["id"]): "Sam", str(box["id"]): True},
        },
    )
    assert ok.status_code == 201, ok.text
    # an untyped ticket cannot be switched to the type without values
    plain = make_ticket()
    assert admin.patch(f"/api/v1/tickets/{plain['id']}", json={"type_id": tid}).status_code == 409
    sw = admin.patch(
        f"/api/v1/tickets/{plain['id']}",
        json={
            "type_id": tid,
            "custom_values": {str(req["id"]): "Kim", str(box["id"]): True},
        },
    )
    assert sw.status_code == 200 and sw.json()["type_name"] == "New hire"
    # ordinary edits do not re-demand required fields
    assert (
        admin.patch(f"/api/v1/tickets/{ok.json()['id']}", json={"subject": "New"}).status_code
        == 200
    )
    # clearing the type is allowed and keeps the stored values
    cleared = admin.patch(f"/api/v1/tickets/{plain['id']}", json={"type_id": None})
    assert cleared.status_code == 200 and cleared.json()["type_id"] is None
    assert cleared.json()["custom_values"][str(req["id"])] == "Kim"
    assert admin.get(f"/api/v1/tickets/{plain['id']}/custom-fields").json() == []


def test_switching_type_retains_old_values_and_rejects_foreign_fields(admin, ttype, make_ticket):
    other = admin.post("/api/v1/ticket-types", json={"name": "Outage"}).json()
    mine = add_field(admin, ttype["id"], name="Laptop")
    theirs = add_field(admin, other["id"], name="Site")
    t = make_ticket(type_id=ttype["id"], custom_values={str(mine["id"]): "Dell"})
    # a field from another type is unknown here
    bad = admin.patch(
        f"/api/v1/tickets/{t['id']}", json={"custom_values": {str(theirs["id"]): "x"}}
    )
    assert bad.status_code == 409
    sw = admin.patch(
        f"/api/v1/tickets/{t['id']}",
        json={"type_id": other["id"], "custom_values": {str(theirs["id"]): "HQ"}},
    )
    assert sw.status_code == 200
    assert sw.json()["custom_values"] == {str(mine["id"]): "Dell", str(theirs["id"]): "HQ"}
    assert [v["name"] for v in admin.get(f"/api/v1/tickets/{t['id']}/custom-fields").json()] == [
        "Site"
    ]
    back = admin.patch(f"/api/v1/tickets/{t['id']}", json={"type_id": ttype["id"]})
    assert back.status_code == 200
    assert admin.get(f"/api/v1/tickets/{t['id']}/custom-fields").json()[0]["value"] == "Dell"


def test_archived_type_and_field_rules(admin, ttype, make_ticket):
    f = add_field(admin, ttype["id"], name="Laptop")
    t = make_ticket(type_id=ttype["id"], custom_values={str(f["id"]): "Dell"})
    admin.post(f"/api/v1/custom-fields/{f['id']}/archive")
    assert admin.get(f"/api/v1/tickets/{t['id']}/custom-fields").json() == []
    assert admin.get(f"/api/v1/tickets/{t['id']}").json()["custom_values"] == {str(f["id"]): "Dell"}
    assert (
        admin.patch(
            f"/api/v1/tickets/{t['id']}", json={"custom_values": {str(f["id"]): "HP"}}
        ).status_code
        == 409
    )
    admin.post(f"/api/v1/ticket-types/{ttype['id']}/archive")
    # an archived type cannot be chosen for a new ticket or gain fields
    r = admin.post(
        "/api/v1/tickets",
        json={"organization_id": t["organization_id"], "subject": "S", "type_id": ttype["id"]},
    )
    assert r.status_code == 409
    nf = admin.post(
        f"/api/v1/ticket-types/{ttype['id']}/fields", json={"name": "N", "field_type": "text"}
    )
    assert nf.status_code == 409
    assert admin.post(f"/api/v1/custom-fields/{f['id']}/unarchive").status_code == 409
    # the ticket keeps its (archived) type
    assert admin.get(f"/api/v1/tickets/{t['id']}").json()["type_name"] == "New hire"


def test_type_filter_on_ticket_list(admin, ttype, make_ticket):
    a = make_ticket(type_id=ttype["id"])
    make_ticket()
    got = admin.get("/api/v1/tickets", params={"type_id": ttype["id"]}).json()
    assert [x["id"] for x in got["items"]] == [a["id"]]


def test_permissions(admin, login, ttype):
    f = add_field(admin, ttype["id"], name="F")
    tech, ro = login("tech"), login("read_only")
    for c in (tech, ro):
        assert c.get(f"/api/v1/ticket-types/{ttype['id']}/fields").status_code == 200
    for c in (tech, ro):
        assert (
            c.post(
                f"/api/v1/ticket-types/{ttype['id']}/fields",
                json={"name": "Z", "field_type": "text"},
            ).status_code
            == 403
        )
        assert c.patch(f"/api/v1/custom-fields/{f['id']}", json={"name": "Q"}).status_code == 403
        assert c.post(f"/api/v1/custom-fields/{f['id']}/archive").status_code == 403
        assert c.post(f"/api/v1/custom-fields/{f['id']}/unarchive").status_code == 403
        assert c.post("/api/v1/ticket-types", json={"name": "Nope"}).status_code == 403
    # read-only cannot write custom values; techs can
    t = admin.post(
        "/api/v1/tickets",
        json={
            "organization_id": admin.post("/api/v1/organizations", json={"name": "P Co"}).json()[
                "id"
            ],
            "subject": "S",
        },
    ).json()
    body = {"type_id": ttype["id"], "custom_values": {str(f["id"]): "v"}}
    assert ro.patch(f"/api/v1/tickets/{t['id']}", json=body).status_code == 403
    assert tech.patch(f"/api/v1/tickets/{t['id']}", json=body).status_code == 200


def test_changes_are_audited(admin, ttype, make_ticket, owner):
    f = add_field(admin, ttype["id"], name="F")
    admin.patch(f"/api/v1/custom-fields/{f['id']}", json={"name": "G"})
    admin.post(f"/api/v1/custom-fields/{f['id']}/archive")
    admin.post(f"/api/v1/custom-fields/{f['id']}/unarchive")
    actions = {
        r[0]
        for r in owner.execute(
            text(
                "SELECT action FROM audit_log WHERE action LIKE 'custom_field.%' OR "
                "action LIKE 'ticket_type.%'"
            )
        )
    }
    assert {
        "ticket_type.create",
        "custom_field.create",
        "custom_field.update",
        "custom_field.archive",
        "custom_field.unarchive",
    } <= actions


def test_portal_shows_only_client_visible_filled_fields(admin, ttype, sign_in, two_clients):
    a, _ = two_clients
    pat = add_contact(admin, a, "Pat", "pat@acme.com")
    shown = add_field(admin, ttype["id"], name="Laptop model", client_visible=True)
    hidden = add_field(admin, ttype["id"], name="Internal cost code")
    empty = add_field(admin, ttype["id"], name="Shown but empty", client_visible=True)
    assert empty
    t = admin.post(
        "/api/v1/tickets",
        json={
            "organization_id": a,
            "contact_id": pat["id"],
            "subject": "Hire",
            "type_id": ttype["id"],
            "custom_values": {str(shown["id"]): "Dell 5440", str(hidden["id"]): "SECRET-77"},
        },
    )
    assert t.status_code == 201, t.text
    d = sign_in("pat@acme.com").get(f"/api/v1/portal/tickets/{t.json()['id']}")
    assert "SECRET-77" not in d.text and "Internal cost code" not in d.text
    assert d.json()["custom_fields"] == [{"name": "Laptop model", "value": "Dell 5440"}]


# ---- ticket list: filter by custom field values ----
def _numbers(client, *filters, **params):
    r = client.get("/api/v1/tickets", params={"custom_field": list(filters), **params})
    assert r.status_code == 200, r.text
    assert r.json()["total"] == len(r.json()["items"])
    return {t["number"] for t in r.json()["items"]}


def test_list_filters_by_each_field_type(admin, ttype, make_ticket):
    tid = ttype["id"]
    ids = {
        k: add_field(
            admin, tid, name=k, field_type=k, options=["Dell", "HP"] if k == "dropdown" else None
        )["id"]
        for k in ("text", "number", "date", "dropdown", "checkbox")
    }

    def make(**vals):
        values = {str(ids[k]): v for k, v in vals.items()}
        return make_ticket(type_id=tid, custom_values=values)["number"]

    a = make(text="50% Off_site", number=3, date="2026-03-04", dropdown="HP", checkbox=True)
    b = make(text="Onsite", number=3.5, date="2026-03-05", dropdown="Dell", checkbox=False)
    c = make()
    make_ticket()  # no type: never matches

    def by(**vals):
        return _numbers(admin, *[f"{ids[k]}:{v}" for k, v in vals.items()])

    assert by(text="site") == {a, b}
    assert by(text="ONSITE") == {b}
    assert by(text="%") == {a} and by(text="_") == {a}  # not wildcards
    assert by(number="3") == {a} and by(number="3.0") == {a} and by(number="3.5") == {b}
    assert by(date="2026-03-05") == {b}
    assert by(dropdown="HP") == {a}
    assert by(checkbox="true") == {a} and by(checkbox="false") == {b, c}
    assert by(text="site", dropdown="Dell") == {b}  # combined with AND
    assert by(text="site", dropdown="Acer") == set()


def test_list_filter_ignores_values_left_from_another_type(admin, ttype, make_ticket):
    f = add_field(admin, ttype["id"], name="Laptop")
    t = make_ticket(type_id=ttype["id"], custom_values={str(f["id"]): "Dell"})
    assert _numbers(admin, f"{f['id']}:dell") == {t["number"]}
    other = admin.post("/api/v1/ticket-types", json={"name": "Move"}).json()
    admin.patch(f"/api/v1/tickets/{t['id']}", json={"type_id": other["id"]})
    assert _numbers(admin, f"{f['id']}:dell") == set()


def test_list_filter_rejects_bad_input(admin, ttype):
    num = add_field(admin, ttype["id"], name="Seats", field_type="number")["id"]
    box = add_field(admin, ttype["id"], name="VPN", field_type="checkbox")["id"]
    gone = add_field(admin, ttype["id"], name="Old")["id"]
    admin.post(f"/api/v1/custom-fields/{gone}/archive")
    for bad in (
        "x",
        "1",
        f"{num}:",
        f"{num}:many",
        f"{num}:nan",
        f"{num}:1e999",
        f"{box}:yes",
        f"{gone}:x",
        "99999:x",
        "9" * 30 + ":x",
        f"{num}:\x00",
    ):
        r = admin.get("/api/v1/tickets", params={"custom_field": bad})
        assert r.status_code == 409, bad


# ---- portal new-ticket form ----
def test_portal_offers_only_types_with_client_fields(
    admin,
    ttype,
    sign_in,  # noqa: F811
    two_clients,  # noqa: F811
):
    tid = ttype["id"]
    shown = add_field(admin, tid, name="Manager", required=True, client_visible=True)
    hidden = add_field(admin, tid, name="Cost centre", required=True)
    old = add_field(admin, tid, name="Old", client_visible=True)
    admin.post(f"/api/v1/custom-fields/{old['id']}/archive")
    internal = admin.post("/api/v1/ticket-types", json={"name": "Internal only"}).json()
    add_field(admin, internal["id"], name="Secret")
    retired = admin.post("/api/v1/ticket-types", json={"name": "Retired"}).json()
    add_field(admin, retired["id"], name="Was shown", client_visible=True)
    admin.post(f"/api/v1/ticket-types/{retired['id']}/archive")

    a, _ = two_clients
    add_contact(admin, a, "Form", "form@acme.com")
    portal = sign_in("form@acme.com")
    types = portal.get("/api/v1/portal/ticket-types").json()
    assert types == [
        {
            "id": tid,
            "name": "New hire",
            "fields": [
                {
                    "id": shown["id"],
                    "name": "Manager",
                    "field_type": "text",
                    "options": None,
                    "required": True,
                }
            ],
        }
    ]

    def open_(**kw):
        body = {"subject": "New starter", "description": "Monday", **kw}
        return portal.post("/api/v1/portal/tickets", json=body)

    # required client fields are enforced; hidden ones look unknown and never block
    r = open_(type_id=tid)
    assert r.status_code == 409 and "Manager" in r.json()["detail"]
    r = open_(type_id=tid, custom_values={str(shown["id"]): "Ann", str(hidden["id"]): "X"})
    assert r.status_code == 409 and "Cost centre" not in r.json()["detail"]
    for t in (internal, retired):
        assert open_(type_id=t["id"]).status_code == 409
    assert open_(custom_values={str(shown["id"]): "Ann"}).status_code == 409  # no type
    ok = open_(type_id=tid, custom_values={str(shown["id"]): "Ann"})
    assert ok.status_code == 201, ok.text
    seen = portal.get(f"/api/v1/portal/tickets/{ok.json()['id']}").json()
    assert seen["custom_fields"] == [{"name": "Manager", "value": "Ann"}]
    staff = admin.get(f"/api/v1/tickets/{ok.json()['id']}").json()
    assert staff["type_id"] == tid and staff["custom_values"] == {str(shown["id"]): "Ann"}
    assert open_().status_code == 201  # the plain form still works


def test_values_json_cannot_store_are_refused(admin, ttype, make_ticket):
    num = add_field(admin, ttype["id"], name="Seats", field_type="number")["id"]
    text_ = add_field(admin, ttype["id"], name="Note")["id"]
    t = make_ticket(type_id=ttype["id"])

    def put(raw):  # raw JSON: the client library refuses to write NaN itself
        return admin.patch(
            f"/api/v1/tickets/{t['id']}",
            content='{"custom_values": {' + raw + "}}",
            headers={"Content-Type": "application/json"},
        )

    for bad in ("NaN", "Infinity", "-Infinity", "1e999", "1" + "0" * 400):
        r = put(f'"{num}": {bad}')
        assert r.status_code == 409 and "Seats" in r.json()["detail"], bad
    assert put(f'"{text_}": "a\\u0000b"').status_code == 409
    assert put(f'"{num}": 1e6, "{text_}": "ok"').status_code == 200
