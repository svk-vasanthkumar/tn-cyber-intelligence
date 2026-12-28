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


def text_runs(line: str):
    """Shape Tamil runs separately and preserve logical text for /ActualText."""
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
            yield [(0, "Courier", piece, None)]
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
                runs.append((x, "TNTamil", shaped, part))
                x += width
                continue
        plain = json.dumps(part, ensure_ascii=True)[1:-1]
        for piece in re.findall(r"\S{1,90}|\s{1,90}", plain):
            width = len(piece) * 5.4
            if x + width > 500:
                yield runs
                runs = []
                x = 0
            runs.append((x, "Courier", piece, None))
            x += width
    if runs:
        yield runs


def text_lines(line: str):
    """Shape Tamil runs separately so a Latin prefix cannot select Latin shaping."""
    for runs in text_runs(line):
        yield [(offset, font, piece) for offset, font, piece, _ in runs]


def _format_value(value, indent: int = 0) -> list[str]:
    """Format nested dicts/lists into readable labeled lines instead of raw repr()."""
    pad = "  " * indent
    if value is None:
        return [f"{pad}None recorded"]
    if isinstance(value, dict):
        if not value:
            return [f"{pad}None recorded"]
        lines = []
        for k, v in value.items():
            label = str(k).replace("_", " ").capitalize()
            if isinstance(v, (dict, list)) and v:
                lines.append(f"{pad}{label}:")
                lines.extend(_format_value(v, indent + 1))
            elif isinstance(v, list):
                lines.append(f"{pad}{label}: []")
            else:
                lines.append(f"{pad}{label}: {v}")
        return lines
    if isinstance(value, list):
        if not value:
            return [f"{pad}None recorded"]
        if all(not isinstance(item, (dict, list)) for item in value):
            return [f"{pad}" + ", ".join(str(item) for item in value)]
        lines = []
        for item in value:
            sub = _format_value(item, indent + 1)
            if sub:
                lines.append(f"{pad}- {sub[0].lstrip()}")
                lines.extend(sub[1:])
        return lines
    return [f"{pad}{value}"]


def _actual_text_hex(text: str) -> str:
    return (b"\xfe\xff" + text.encode("utf-16-be")).hex().upper()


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
        if y < 165:
            canvas.showPage()
            y = page()
        canvas.setFillColorRGB(0.02, 0.37, 0.4)
        canvas.setFont("Helvetica-Bold", 12)
        canvas.drawString(40, y, key.replace("_", " ").title())
        y -= 18
        rows = value if isinstance(value, list) else [value]
        for row in rows or ["None recorded"]:
            logical_lines = (
                _format_value(row)
                if isinstance(row, dict)
                else [str(row) if row is not None else "None recorded"]
            )
            block_runs = [runs for ln in logical_lines for runs in text_runs(ln)]
            block_height = len(block_runs) * 14 + 4
            if block_height <= 640 and y - block_height < 54:
                canvas.showPage()
                y = page()
            for runs in block_runs:
                if y < 54:
                    canvas.showPage()
                    y = page()
                canvas.setFillColorRGB(0.09, 0.15, 0.23)
                for offset, font, piece, logical in runs:
                    canvas.setFont(font, 9)
                    if logical is not None:
                        canvas._code.append(
                            f"/Span << /ActualText <{_actual_text_hex(logical)}> >> BDC"
                        )
                        canvas.drawString(40 + offset, y, piece)
                        canvas._code.append("EMC")
                    else:
                        canvas.drawString(40 + offset, y, piece)
                y -= 14
            y -= 4
        y -= 9
    canvas.save()
    return buf.getvalue()
