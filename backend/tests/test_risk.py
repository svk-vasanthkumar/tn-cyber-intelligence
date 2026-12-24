import unittest

from app.agents.risk import level, score


class RiskTests(unittest.TestCase):
    def test_boundaries(self):
        self.assertEqual(
            [level(n) for n in (0, 24, 25, 49, 50, 74, 75, 100)],
            ["Low", "Low", "Medium", "Medium", "High", "High", "Critical", "Critical"],
        )

    def test_missing(self):
        self.assertEqual(score({"context": {"flags": ["urgency"]}}).level, "Unknown")

    def test_dedupe(self):
        r = score(
            {
                "website": [{"flags": ["punycode"]}] * 2,
                "domain": [{"flags": ["punycode"]}],
                "payment": {"flags": ["shared_payment"]},
                "correlation": [{}],
            }
        )
        self.assertEqual(len(r.contributions), 2)
        self.assertEqual(r.score, 33)
