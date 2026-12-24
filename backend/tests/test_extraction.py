
import unittest

from app.agents.extraction_agent import ExtractionAgent


class TestExtractionAgent(unittest.TestCase):

    def setUp(self):
        self.agent = ExtractionAgent()

    def extract_keys(self, text):

        return {
            (
                item["indicator_type"],
                item["normalized_value"]
            )
            for item in self.agent.extract(text)
        }

    def test_url_and_domain(self):

        result = self.extract_keys(
            "Visit https://fake-bank.example/login"
        )

        self.assertIn(
            ("url", "https://fake-bank.example/login"),
            result
        )

        self.assertIn(
            ("domain", "fake-bank.example"),
            result
        )

    def test_email(self):

        result = self.extract_keys(
            "Contact support@example.com"
        )

        self.assertIn(
            ("email", "support@example.com"),
            result
        )

    def test_phone(self):

        result = self.extract_keys(
            "Contact +91 90000 00000"
        )

        self.assertIn(
            ("phone", "+919000000000"),
            result
        )

    def test_upi(self):

        result = self.extract_keys(
            "Payment identifier demo@ybl"
        )

        self.assertIn(
            ("upi", "demo@ybl"),
            result
        )

    def test_ip_address(self):

        result = self.extract_keys(
            "Server IP 192.0.2.10"
        )

        self.assertIn(
            ("ip_address", "192.0.2.10"),
            result
        )

    def test_invalid_ip(self):

        result = self.extract_keys(
            "Invalid IP 999.999.999.999"
        )

        self.assertFalse(
            any(
                item[0] == "ip_address"
                for item in result
            )
        )

    def test_duplicate_removal(self):

        result = self.agent.extract(
            "https://demo.example "
            "https://demo.example"
        )

        urls = [
            item for item in result
            if item["indicator_type"] == "url"
        ]

        self.assertEqual(len(urls), 1)

    def test_social_profile(self):

        result = self.extract_keys(
            "https://instagram.com/demo_account"
        )

        self.assertIn(
            (
                "social_profile",
                "https://instagram.com/demo_account"
            ),
            result
        )

    def test_messaging_link(self):

        result = self.extract_keys(
            "https://t.me/demo_account"
        )

        self.assertIn(
            (
                "messaging_link",
                "https://t.me/demo_account"
            ),
            result
        )

    def test_empty_text(self):

        self.assertEqual(
            self.agent.extract(""),
            []
        )


if __name__ == "__main__":
    unittest.main()
