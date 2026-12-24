import unittest
from unittest.mock import patch

from app.agents.website import HTTPException, Website, inspect_site


class WebsiteTests(unittest.TestCase):
    @patch("socket.getaddrinfo", side_effect=AssertionError)
    def test_offline(self, dns):
        r = inspect_site(
            Website(
                url="https://x@127.0.0.1:443/%76erify",
                html='<title>Demo</title><meta http-equiv="refresh"><form action="//other.example"><input type=password><input name=cvv>',
            )
        )
        self.assertTrue(
            {
                "ip_host",
                "userinfo",
                "password_field",
                "payment_form",
                "external_action",
                "meta_refresh",
                "encoded",
            }
            <= set(r.flags)
        )
        self.assertIsNone(r.tls_verified)
        self.assertEqual(r.metadata["title"], "Demo")
        dns.assert_not_called()

    def test_bad(self):
        for url in ("file:///tmp", "http://bad host", "http://x:99999"):
            with self.assertRaises(HTTPException):
                inspect_site(Website(url=url))
