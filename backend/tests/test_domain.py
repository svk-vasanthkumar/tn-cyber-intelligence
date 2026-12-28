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
        for doc_ip in ("192.0.2.10", "198.51.100.5", "203.0.113.99", "2001:db8::1"):
            self.assertEqual(
                analyze_domain(Domain(host=doc_ip)).addresses[doc_ip], "documentation"
            )
        for priv_ip in ("10.0.0.1", "192.168.1.10", "172.16.0.5"):
            self.assertEqual(
                analyze_domain(Domain(host=priv_ip)).addresses[priv_ip], "private"
            )
        self.assertEqual(
            analyze_domain(Domain(host="169.254.1.2")).addresses["169.254.1.2"],
            "link_local",
        )
        self.assertEqual(
            analyze_domain(Domain(host="224.0.0.1")).addresses["224.0.0.1"],
            "multicast",
        )
        self.assertEqual(
            analyze_domain(Domain(host="240.0.0.1")).addresses["240.0.0.1"],
            "reserved",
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
