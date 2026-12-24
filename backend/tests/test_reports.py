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
