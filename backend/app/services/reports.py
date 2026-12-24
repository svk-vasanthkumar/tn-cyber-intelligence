import json
from io import BytesIO
from textwrap import wrap

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy.orm import Session

from app.models.workflow import Report


def summarize(db: Session, uid: str, state: dict) -> str:
    count = len(state.get("indicators", []))
    links = len(state.get("correlation", []))
    priority = state.get("risk", {}).get("level", "Unknown")
    summary = f"{count} indicators extracted. {links} shared indicator groups. Review priority: {priority}."
    db.add(Report(case_id=uid, summary=summary))
    db.flush()
    return summary


def pdf(report: dict) -> bytes:
    buf = BytesIO()
    canvas = Canvas(buf, pagesize=A4)
    canvas.setTitle("TN Cyber Intelligence | Investigation")

    def page() -> int:
        canvas.setFillColorRGB(0.05, 0.16, 0.26)
        canvas.rect(0, 760, 596, 82, fill=1, stroke=0)
        canvas.setFillColorRGB(1, 1, 1)
        canvas.setFont("Helvetica-Bold", 16)
        canvas.drawString(40, 805, "TN Cyber Intelligence")
        canvas.setFont("Courier", 10)
        canvas.drawString(40, 781, report["id"])
        canvas.drawRightString(550, 805, report["classification"].upper())
        canvas.setFillColorRGB(0.22, 0.32, 0.4)
        canvas.setFont("Helvetica", 9)
        canvas.drawString(
            40,
            27,
            "Restricted   /   Review priority does not establish guilt.   /   Unicode preserved in JSON.",
        )
        canvas.drawRightString(550, 27, str(canvas.getPageNumber()))
        return 726

    y = page()
    for key, value in report.items():
        if key in ("id", "classification"):
            continue
        if y < 95:
            canvas.showPage()
            y = page()
        canvas.setFillColorRGB(0.02, 0.37, 0.4)
        canvas.setFont("Helvetica-Bold", 12)
        canvas.drawString(40, y, key.replace("_", " ").title())
        y -= 18
        rows = value if isinstance(value, list) else [value]
        for row in rows or ["None recorded"]:
            if isinstance(row, dict):
                line = "   |   ".join(
                    f"{k.replace('_', ' ').capitalize()} = {v}"
                    for k, v in row.items()
                    if v is not None
                )
            else:
                line = str(row) if row is not None else "None recorded"
            line = json.dumps(line, ensure_ascii=True)[1:-1]
            for piece in wrap(line, 94, break_on_hyphens=False):
                if y < 54:
                    canvas.showPage()
                    y = page()
                canvas.setFillColorRGB(0.09, 0.15, 0.23)
                canvas.setFont("Courier", 9)
                canvas.drawString(40, y, piece)
                y -= 12
            y -= 4
        y -= 9
    canvas.save()
    return buf.getvalue()
