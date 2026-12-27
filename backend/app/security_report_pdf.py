"""The security report a client can keep, rendered once from security_report.summary()."""

from datetime import datetime
from io import BytesIO
from zoneinfo import ZoneInfo

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import KeepTogether, SimpleDocTemplate, Spacer, Table

from app.invoice_pdf import seller_heading
from app.models import Settings
from app.quote_pdf import _p


def _day(iso: str | None, zone: str) -> str:
    if iso is None:
        return "Never"
    at = datetime.fromisoformat(iso).astimezone(ZoneInfo(zone))
    return f"{at.day} {at:%B %Y}"


def _change(row: dict) -> str:
    now, before = row["problems"], row["problems_before"]
    if now is None or before is None:
        return "-"
    return "same" if now == before else f"{now - before:+d}"


def render_security_report(snap: dict, seller: Settings) -> bytes:
    styles = getSampleStyleSheet()
    body = ParagraphStyle("b", parent=styles["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=body, fontSize=8, textColor=colors.grey)
    bold = ParagraphStyle("bo", parent=body, fontName="Helvetica-Bold")
    right = ParagraphStyle("r", parent=body, alignment=2)
    rbold = ParagraphStyle("rb", parent=bold, alignment=2)
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontSize=20, spaceAfter=2)
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontSize=11, spaceBefore=10)
    big = ParagraphStyle("p", parent=h1, fontSize=26, leading=30)

    zone = seller.timezone
    made = _day(snap["made_at"], zone)
    measured = _day(snap["as_of"], zone) if snap["devices"] else "not measured"
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        pageCompression=0,
        title=f"Security report {made}",
    )
    top = [("VALIGN", (0, 0), (-1, -1), "TOP")]
    story = [
        Table(
            [
                [
                    seller_heading(seller.logo, seller.company_name, h1, bold),
                    _p("SECURITY REPORT", ParagraphStyle("t", parent=h1, fontSize=16, alignment=2)),
                ]
            ],
            colWidths=[4 * inch, 3 * inch],
            style=top,
        ),
        _p(seller.company_address, body),
        Spacer(1, 12),
        Table(
            [
                [
                    [_p("PREPARED FOR", small), _p(snap["client_name"], bold)],
                    [
                        _p(f"Report made: {made}", body),
                        _p(f"Devices measured: {measured}", body),
                    ],
                ]
            ],
            colWidths=[4 * inch, 3 * inch],
            style=top,
        ),
        Spacer(1, 8),
    ]
    if not snap["devices"]:
        story.append(_p("No devices are on record for this client, so nothing is measured.", bold))
    elif snap["out_of_date"] or snap["as_of"] is None:
        story.append(_p("The numbers in this report are old or missing. See the date above.", bold))
    score, coverage = snap["score"], snap["coverage"]
    story += [
        _p("Score", small),
        _p("No score" if score is None else f"{score} out of 100", big),
        _p(
            ("Nothing" if coverage is None else f"{coverage} %")
            + " of the score could be measured. The score is the share of checked settings that "
            "are in order, and important settings count more. There is no score when less than "
            f"{snap['min_coverage']} % could be measured.",
            body,
        ),
        _p(f"Checks on {snap['devices']} {'device' if snap['devices'] == 1 else 'devices'}", h2),
    ]
    rows = [
        [
            _p("Problem", bold),
            _p("Devices", rbold),
            _p("Change", rbold),
            _p("Accepted for now", rbold),
            _p("Could not be checked", rbold),
        ]
    ]
    for r in snap["checks"]:
        unread = r["problems"] is None
        rows.append(
            [
                _p(r["label"], body),
                _p("Not measured" if unread else str(r["problems"]), right),
                _p(_change(r), right),
                _p(str(r["accepted"]), right),
                _p("-" if unread else str(r["not_measured"]), right),
            ]
        )
    before = snap["before_made_at"]
    story += [
        Table(
            rows,
            colWidths=[2.9 * inch, 1.05 * inch, 0.75 * inch, 1.05 * inch, 1.25 * inch],
            repeatRows=1,
            style=[
                ("LINEBELOW", (0, 0), (-1, 0), 0.7, colors.black),
                ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.lightgrey),
                *top,
            ],
        ),
        _p(
            f"Change is since the report of {_day(before, zone)}."
            if before
            else "This is the first report, so there is no change to show.",
            small,
        ),
        KeepTogether(
            [
                _p("What we do not measure", h2),
                _p(
                    "Nothing in this report checks these, so a zero does not mean they are fine:\n"
                    + "\n".join(f"- {x}" for x in snap["not_measured"]),
                    body,
                ),
                _p("This is our own measurement, not an independent audit or a certificate.", bold),
            ]
        ),
    ]
    doc.build(story)
    return buf.getvalue()
