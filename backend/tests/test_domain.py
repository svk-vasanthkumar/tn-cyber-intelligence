import unittest
from datetime import UTC, datetime

from app.agents.domain import Domain, HTTPException, analyze_domain, relationships


class DomainTests(unittest.TestCase):
    def test_unknown(self):
        r = analyze_domain(Domain(host="a.example.co.in"))
        self.assertEqual((r.age_days, r.subdomain, r.flags), (None, "a", []))
        self.assertEqual(
            analyze_domain(Domain(host="::1")).addresses["::1"], "loopback"
        )
        with self.assertRaises(HTTPException):
            analyze_domain(Domain(host="-invalid.example"))

    def test_fixture(self):
        d = Domain(
            host="bücher.example",
            dns={"NS": ["ns.example"]},
            verified_date=True,
            rdap={
                "events": [
                    {"eventAction": "registration", "eventDate": datetime.now(UTC)}
                ]
            },
        )
        self.assertIn("recent_registration", analyze_domain(d).flags)
        self.assertEqual(
            len(relationships([d, Domain(host="a.example", dns=d.dns)])["ns.example"]),
            2,
        )
