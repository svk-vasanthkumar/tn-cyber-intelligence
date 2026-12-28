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

    def test_multilingual_context_flags(self):
        tg = score({"complaint": {"description": "udane otp share pannunga"}})
        reasons_tg = {f.reason for f in tg.contributions}
        self.assertEqual(reasons_tg, {"urgency", "credential request"})
        ta = score({"complaint": {"description": "உடனே ஓடிபி அனுப்பவும்"}})
        reasons_ta = {f.reason for f in ta.contributions}
        self.assertEqual(reasons_ta, {"urgency", "credential request"})
        benign = score(
            {"complaint": {"description": "I received a normal refund after returning shoes."}}
        )
        self.assertEqual(benign.score, 0)
        self.assertEqual(benign.contributions, [])
