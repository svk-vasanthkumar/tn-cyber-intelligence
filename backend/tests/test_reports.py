import unittest

from app.services.reports import pdf


class Reports(unittest.TestCase):
    def test_long_text(self):
        data = pdf(
            {"id": "abc", "classification": "preliminary", "summary": "பணம் " * 500}
        )
        self.assertTrue(data.startswith(b"%PDF-"))
        self.assertIn(b"/Count ", data)
