"""A client's own assessment against NIST SP 800-171 Revision 2.

People decide every answer. What the device checks show is listed beside a requirement as a hint,
and never changes an answer. This is a self-assessment, not a certification, and it gives no
official score."""

from sqlalchemy import select

from app import audit, security_report
from app import repositories as repo
from app import security_posture as posture
from app.compliance_controls import CONTROLS, FRAMEWORK, HINTS, SOURCE_URL
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import ComplianceAnswer, Organization

STATUSES = ("met", "partly", "not_met", "not_applicable")


def _org(ctx: Ctx, organization_id: int) -> None:
    if repo.get_organization(ctx.db, ctx.scope, organization_id) is None:
        raise NotFound("Organization not found")


def _answer_out(a: ComplianceAnswer | None) -> dict:
    return {
        "status": a.status if a else None,
        "owner": a.owner if a else "",
        "note": a.note if a else "",
        "evidence": a.evidence if a else "",
        "answered_by": a.author.display_name if a else None,
        "answered_at": a.answered_at if a else None,
    }


def assessment(ctx: Ctx, organization_id: int) -> dict:
    """Every requirement with its answer and what the device checks show."""
    _org(ctx, organization_id)
    q = select(ComplianceAnswer).where(
        ComplianceAnswer.organization_id == organization_id,
        ComplianceAnswer.framework == FRAMEWORK,
    )
    answers = {a.control: a for a in ctx.db.scalars(q)}
    try:
        measured = security_report.summary(ctx, organization_id)
    except NotFound:  # an inactive client: its devices are not checked
        measured = None
    checks = {c["check"]: c for c in measured["checks"]} if measured else {}
    keep = ("check", "label", "problems", "accepted", "not_measured")
    counts = dict.fromkeys(STATUSES, 0)
    for a in answers.values():
        counts[a.status] += 1
    return {
        "source_url": SOURCE_URL,
        "devices": measured["devices"] if measured else 0,
        "measured_at": measured["as_of"] if measured else None,
        "out_of_date": measured["out_of_date"] if measured else False,
        "total": len(CONTROLS),
        "counts": {**counts, "not_assessed": len(CONTROLS) - len(answers)},
        "controls": [
            {
                "control": key,
                "family": family,
                "text": text,
                **_answer_out(answers.get(key)),
                "hints": [
                    {k: checks[c][k] for k in keep} for c in HINTS.get(key, ()) if c in checks
                ],
            }
            for key, (family, text) in CONTROLS.items()
        ],
    }


def answer(ctx: Ctx, organization_id: int, control: str, data: dict) -> dict:
    """Save a person's answer to one requirement. No status takes the answer back."""
    _org(ctx, organization_id)
    if control not in CONTROLS:
        raise NotFound("Requirement not found")
    status = data["status"]
    if status == "met" and not data["evidence"]:
        raise Conflict("Say what shows that this is met")
    if status == "not_applicable" and not data["note"]:
        raise Conflict("Say why this does not apply")
    # Two people answering at the same time take turns
    ctx.db.execute(
        select(Organization.id)
        .where(Organization.id == organization_id)
        .with_for_update(key_share=True)
    )
    row = ctx.db.scalar(
        select(ComplianceAnswer).where(
            ComplianceAnswer.organization_id == organization_id,
            ComplianceAnswer.framework == FRAMEWORK,
            ComplianceAnswer.control == control,
        )
    )
    before = audit.snapshot(row) if row else None
    if status is None:
        if row is None:
            return _answer_out(None)
        audit.record(
            ctx.db,
            ctx.user,
            "compliance.answer_removed",
            row,
            organization_id=organization_id,
            before=before,
        )
        ctx.db.delete(row)
        ctx.db.flush()
        return _answer_out(None)
    if row is None:
        row = ComplianceAnswer(
            organization_id=organization_id, framework=FRAMEWORK, control=control
        )
        ctx.db.add(row)
    for key in ("status", "owner", "note", "evidence"):
        setattr(row, key, data[key])
    row.answered_by = ctx.user.id
    row.answered_at = posture._now()
    ctx.db.flush()
    ctx.db.refresh(row)
    audit.record(
        ctx.db,
        ctx.user,
        "compliance.answered",
        row,
        organization_id=organization_id,
        before=before,
        after=audit.snapshot(row),
    )
    return _answer_out(row)
