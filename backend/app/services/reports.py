import json
import os
import re
from io import BytesIO
from pathlib import Path
from textwrap import wrap
from threading import Lock

from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFError, TTFont, shapeStr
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


TAMIL = re.compile(r"([\u0b80-\u0bff]+)")
FONT = Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts" / "Nirmala.ttc"
font_lock = Lock()


def text_lines(line: str):
    """Shape Tamil runs separately so a Latin prefix cannot select Latin shaping."""
    font = None
    if TAMIL.search(line) and FONT.is_file():
        try:
            with font_lock:
                if "TNTamil" not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont("TNTamil", str(FONT)))
                font = pdfmetrics.getFont("TNTamil")
        except (TTFError, OSError, ImportError):
            font = None
    if not font or not font.shapable:
        for piece in wrap(
            json.dumps(line, ensure_ascii=True)[1:-1], 94, break_on_hyphens=False
        ):
            yield [(0, "Courier", piece)]
        return
    runs = []
    x = 0
    for part in TAMIL.split(line):
        if not part:
            continue
        if (
            TAMIL.fullmatch(part)
            and len(part) <= 90
            and all(font.face.charToGlyph.get(ord(ch)) for ch in part)
        ):
            shaped = shapeStr(part, "TNTamil", 9, force=True)
            width = sum(g.x_advance for g in shaped.__shapeData__) * 0.009
            if width <= 500:
                if x + width > 500:
                    yield runs
                    runs = []
                    x = 0
                runs.append((x, "TNTamil", shaped))
                x += width
                continue
        plain = json.dumps(part, ensure_ascii=True)[1:-1]
        for piece in re.findall(r"\S{1,90}|\s{1,90}", plain):
            width = len(piece) * 5.4
            if x + width > 500:
                yield runs
                runs = []
                x = 0
            runs.append((x, "Courier", piece))
            x += width
    if runs:
        yield runs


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
            for runs in text_lines(line):
                if y < 54:
                    canvas.showPage()
                    y = page()
                canvas.setFillColorRGB(0.09, 0.15, 0.23)
                for offset, font, piece in runs:
                    canvas.setFont(font, 9)
                    canvas.drawString(40 + offset, y, piece)
                y -= 15
            y -= 4
        y -= 9
    canvas.save()
    return buf.getvalue()
