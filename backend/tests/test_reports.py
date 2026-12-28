import unittest

from app.services.reports import pdf


class Reports(unittest.TestCase):
    def test_long_text(self):
        data = pdf(
            {"id": "abc", "classification": "preliminary", "summary": "பணம் " * 500}
        )
        self.assertTrue(data.startswith(b"%PDF-"))
        self.assertIn(b"/Count ", data)

    def test_tamil_runs(self):
        from app.services.reports import FONT, text_lines

        if not FONT.is_file():
            self.skipTest("Nirmala font unavailable")
        rows = list(text_lines("Description = உடனே ஓடிபி கேட்டார்கள். " * 10))
        self.assertGreater(len(rows), 1)
        self.assertTrue(any(font == "TNTamil" for row in rows for _, font, _ in row))
        self.assertTrue(all(0 <= offset <= 505 for row in rows for offset, _, _ in row))

    def test_portable_fallback(self):
        from unittest.mock import patch

        from app.services.reports import text_lines

        with patch("app.services.reports.FONT") as font:
            font.is_file.return_value = False
            self.assertIn("\\u", next(text_lines("பணம்"))[0][2])

    def test_actual_text_and_nested_formatting(self):
        import base64
        import re
        import zlib

        from app.services.reports import FONT

        data = pdf(
            {
                "id": "nested1",
                "classification": "preliminary",
                "observed_submission": {
                    "complaint_ref": "P7-001",
                    "description": "உடனே ஓடிபி கேட்டார்கள்.",
                },
                "linked_groups": [
                    {"indicator_type": "url", "complaints": [{"id": 1, "ref": "A"}]}
                ],
            }
        )
        self.assertTrue(data.startswith(b"%PDF-"))
        decoded = b""
        for match in re.finditer(rb"stream\r?\n(.*?)(?:\r?\n)?endstream", data, re.S):
            chunk = match.group(1)
            for fn in (
                lambda b: zlib.decompress(base64.a85decode(b.strip(), adobe=True)),
                lambda b: zlib.decompress(base64.a85decode(b.rstrip(b"~>").strip(), adobe=False)),
                zlib.decompress,
            ):
                try:
                    decoded += fn(chunk)
                    break
                except Exception:
                    continue
        self.assertGreater(len(decoded), 0)
        self.assertNotIn(b"{'id': 1", decoded)
        if FONT.is_file():
            self.assertIn(b"/ActualText <FEFF", decoded)
