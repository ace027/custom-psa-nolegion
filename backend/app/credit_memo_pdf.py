"""Credit memo PDF: the issued lines and totals, plus where the credit stands today."""

from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Spacer, Table, TableStyle

from app.invoice_pdf import _p, _qty, seller_heading, tax_by_rate
from app.models import CreditMemo, CreditMemoLine, Settings
from app.money import format_money


def render_credit_memo_pdf(
    memo: CreditMemo,
    lines: list[CreditMemoLine],
    settings: Settings,
    *,
    corrects: str | None,
    applied: list[tuple[str, int]],
) -> bytes:
    """`corrects` is the number of the invoice the memo corrects; `applied` lists the live
    applications as (invoice number, cents). Names and addresses are today's: a memo, unlike an
    invoice, stores no copy of them. Clients get this PDF, so the staff-written reasons (why it was
    issued or voided) are left out."""
    void = memo.status == "void"
    styles = getSampleStyleSheet()
    body = ParagraphStyle("body", parent=styles["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("small", parent=body, fontSize=8, textColor=colors.grey)
    right = ParagraphStyle("right", parent=body, alignment=2)
    bold = ParagraphStyle("bold", parent=body, fontName="Helvetica-Bold")
    rbold = ParagraphStyle("rbold", parent=bold, alignment=2)
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontSize=20, spaceAfter=2)
    # Its label is longer than "INVOICE", so it gets a smaller size to stay on one line
    title = ParagraphStyle("title", parent=h1, fontSize=16, alignment=2)

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=f"Credit memo {memo.number}",
        pageCompression=0,
    )
    meta = [["Credit memo #", memo.number], ["Date", memo.memo_date.isoformat()]]
    if corrects:
        meta.append(["Corrects invoice", corrects])
    story = [
        Table(
            [
                [
                    seller_heading(settings.logo, settings.company_name, h1, bold),
                    _p("CREDIT MEMO (VOID)" if void else "CREDIT MEMO", title),
                ]
            ],
            colWidths=[4 * inch, 3 * inch],
            style=[("VALIGN", (0, 0), (-1, -1), "TOP")] if settings.logo else None,
        ),
        _p(settings.company_address, body),
        Spacer(1, 14),
        Table(
            [
                [
                    [
                        _p("CREDIT TO", small),
                        _p(memo.organization.name, bold),
                        _p(memo.organization.billing_address, body),
                    ],
                    Table(
                        [[_p(k, small), _p(v, body)] for k, v in meta],
                        colWidths=[1.1 * inch, 2.0 * inch],
                    ),
                ]
            ],
            colWidths=[3.8 * inch, 3.2 * inch],
            style=[("VALIGN", (0, 0), (-1, -1), "TOP")],
        ),
        Spacer(1, 14),
    ]

    rows = [
        [
            _p("Description", bold),
            _p("Qty", rbold),
            _p("Unit price", rbold),
            _p("Amount", rbold),
            _p("Tax", rbold),
        ]
    ]
    for line in lines:
        rows.append(
            [
                _p(line.description, body),
                _p(_qty(line.quantity), right),
                _p(format_money(line.unit_price_cents), right),
                _p(format_money(line.amount_cents), right),
                _p(f"{line.tax_rate_bp / 100:g}%" if line.tax_rate_bp else "", right),
            ]
        )
    story += [
        Table(
            rows,
            colWidths=[3.4 * inch, 0.7 * inch, 1.1 * inch, 1.1 * inch, 0.7 * inch],
            repeatRows=1,
            style=TableStyle(
                [
                    ("LINEBELOW", (0, 0), (-1, 0), 0.8, colors.black),
                    ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.lightgrey),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            ),
        ),
        Spacer(1, 10),
    ]
    by_rate = tax_by_rate(lines)
    total_row = 2 + len(by_rate)
    totals = [
        ["Subtotal", format_money(memo.subtotal_cents)],
        *by_rate,
        ["Total tax" if by_rate else "Tax", format_money(memo.tax_cents)],
        ["Total credit", format_money(memo.total_cents)],
    ]
    if not void:
        totals += [[f"Applied to {number}", format_money(cents)] for number, cents in applied]
        left = memo.total_cents - sum(cents for _, cents in applied)
        totals.append(["Credit remaining", format_money(left)])
    story.append(
        Table(
            [[_p(a, right), _p(b, rbold)] for a, b in totals],
            colWidths=[5.6 * inch, 1.4 * inch],
            style=[("LINEABOVE", (0, total_row), (-1, total_row), 0.8, colors.black)],
        )
    )

    def watermark(canvas, _doc):
        if void:
            canvas.saveState()
            canvas.setFont("Helvetica-Bold", 90)
            canvas.setFillColor(colors.Color(0.85, 0.85, 0.85, alpha=0.5))
            canvas.translate(LETTER[0] / 2, LETTER[1] / 2)
            canvas.rotate(45)
            canvas.drawCentredString(0, 0, "VOID")
            canvas.restoreState()

    doc.build(story, onFirstPage=watermark, onLaterPages=watermark)
    return buf.getvalue()
