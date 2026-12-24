
from urllib.parse import urlsplit
import ipaddress

from app.utils.patterns import (
    PATTERNS,
    SOCIAL_DOMAINS,
    MESSAGING_DOMAINS
)

from app.utils.normalizer import normalize_indicator


class ExtractionAgent:

    def __init__(self):
        self.name = "Indicator Extraction Agent"
        self.version = "1.0.0"

    @staticmethod
    def matches_domain(host, domains):
        return any(
            host == domain
            or host.endswith("." + domain)
            for domain in domains
        )

    def extract(self, text: str) -> list[dict]:

        results = []
        seen = set()
        occupied = []

        def add_indicator(indicator_type, value):

            normalized = normalize_indicator(
                indicator_type,
                value
            )

            if normalized is None:
                return

            key = (indicator_type, normalized)

            if key in seen:
                return

            seen.add(key)

            results.append({
                "indicator_type": indicator_type,
                "value": value,
                "normalized_value": normalized,
                "extraction_method": "regex"
            })

        def overlaps(start, end):
            return any(
                start < existing_end
                and end > existing_start
                for existing_start, existing_end
                in occupied
            )

        # Extract URLs and associated hosts
        for match in PATTERNS["url"].finditer(text):

            url = match.group().rstrip(".,;!?)]}")

            normalized = normalize_indicator("url", url)

            if normalized is None:
                continue

            add_indicator("url", url)

            occupied.append(match.span())

            host = urlsplit(normalized).hostname or ""

            if host:
                try:
                    ipaddress.ip_address(host)
                    add_indicator("ip_address", host)

                except ValueError:
                    add_indicator("domain", host)

            if self.matches_domain(host, SOCIAL_DOMAINS):
                add_indicator("social_profile", url)

            if self.matches_domain(host, MESSAGING_DOMAINS):
                add_indicator("messaging_link", url)

        # Extract other digital indicators
        extraction_order = [
            "email",
            "upi",
            "ip_address",
            "ethereum_candidate",
            "bitcoin_candidate",
            "phone",
            "domain"
        ]

        for indicator_type in extraction_order:

            pattern = PATTERNS[indicator_type]

            for match in pattern.finditer(text):

                if overlaps(*match.span()):
                    continue

                value = match.group()

                normalized = normalize_indicator(
                    indicator_type,
                    value
                )

                if normalized is None:
                    continue

                add_indicator(indicator_type, value)

                occupied.append(match.span())

        from app.agents.payment import Payment, analyze_payment
        for vpa in analyze_payment(Payment(text=text[:50000])).identifiers:
            add_indicator("upi", vpa)
        return results
