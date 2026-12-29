import ipaddress
import re
from urllib.parse import parse_qs, urlsplit

from app.utils.normalizer import normalize_indicator
from app.utils.patterns import (
    MESSAGING_DOMAINS,
    PATTERNS,
    PAYMENT_GATEWAY_DOMAINS,
    SOCIAL_DOMAINS,
)


class ExtractionAgent:
    def __init__(self):
        self.name = "Indicator Extraction Agent"
        self.version = "2.0.0"

    @staticmethod
    def matches_domain(host, domains):
        return any(host == domain or host.endswith("." + domain) for domain in domains)

    def extract_with_provenance(
        self, text: str, source_field: str = "description"
    ) -> list[dict]:
        """Extract indicators while preserving source field provenance."""
        items = self.extract(text)
        return [
            {**item, "source_field": source_field}
            for item in items
        ]

    def extract(self, text: str) -> list[dict]:

        results = []
        seen = set()
        occupied = []

        def add_indicator(indicator_type, value, method="regex"):

            normalized = normalize_indicator(indicator_type, value)

            if normalized is None:
                return

            key = (indicator_type, normalized)

            if key in seen:
                return

            seen.add(key)

            results.append(
                {
                    "indicator_type": indicator_type,
                    "value": value,
                    "normalized_value": normalized,
                    "extraction_method": method,
                }
            )

        def overlaps(start, end):
            return any(
                start < existing_end and end > existing_start
                for existing_start, existing_end in occupied
            )

        # Extract URLs and associated hosts/platform handles
        for match in PATTERNS["url"].finditer(text):
            url = match.group().rstrip(".,;!?)]}")

            normalized = normalize_indicator("url", url)

            if normalized is None:
                continue

            add_indicator("url", url)

            occupied.append(match.span())

            parts = urlsplit(normalized)
            host = parts.hostname or ""
            path_parts = [p for p in parts.path.split("/") if p]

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

            if self.matches_domain(host, ("instagram.com", "instagr.am")):
                if path_parts and path_parts[0].lower() not in {
                    "p", "reel", "reels", "stories", "explore", "tv"
                }:
                    add_indicator("instagram_handle", path_parts[0])

            if self.matches_domain(host, ("facebook.com", "fb.com", "fb.watch")):
                add_indicator("facebook_profile", url)

            if self.matches_domain(host, ("t.me", "telegram.me")):
                if path_parts:
                    handle = path_parts[0]
                    if handle.lower() == "joinchat" and len(path_parts) > 1:
                        add_indicator("telegram_handle", f"joinchat/{path_parts[1]}")
                    elif re.fullmatch(r"(?:\+[A-Za-z0-9_-]+|[A-Za-z][A-Za-z0-9_]{4,31})", handle):
                        add_indicator("telegram_handle", handle)

            if self.matches_domain(host, ("wa.me", "whatsapp.com")):
                add_indicator("whatsapp_link", url)
                wa_num = None
                if host == "wa.me" and path_parts and re.fullmatch(r"\d{8,15}", path_parts[0]):
                    wa_num = path_parts[0]
                elif "whatsapp.com" in host:
                    phone_qs = parse_qs(parts.query).get("phone", [])
                    if phone_qs and re.fullmatch(r"\d{8,15}", phone_qs[0]):
                        wa_num = phone_qs[0]
                if wa_num and len(wa_num) in (10, 12):
                    add_indicator("phone", wa_num)

            if self.matches_domain(host, PAYMENT_GATEWAY_DOMAINS):
                add_indicator("payment_link", url)

        # Extract payment links (upi://pay?...) not covered by http/https URLs
        for match in PATTERNS["payment_link"].finditer(text):
            val = match.group().rstrip(".,;!?)]}")
            if val.lower().startswith("upi://"):
                add_indicator("payment_link", val)
                occupied.append(match.span())

        # Extract contextual platform handles (Instagram, Telegram, WhatsApp)
        for match in PATTERNS["instagram_context"].finditer(text):
            add_indicator("instagram_handle", "@" + match.group(1), method="context_regex")
        for match in PATTERNS["telegram_context"].finditer(text):
            add_indicator("telegram_handle", "@" + match.group(1), method="context_regex")
        for match in PATTERNS["whatsapp_context"].finditer(text):
            raw_num = match.group(1)
            add_indicator("phone", raw_num, method="context_regex")

        # Extract other digital indicators
        extraction_order = [
            "email",
            "upi",
            "ip_address",
            "ethereum_candidate",
            "bitcoin_candidate",
            "phone",
            "domain",
        ]

        for indicator_type in extraction_order:
            pattern = PATTERNS[indicator_type]

            for match in pattern.finditer(text):
                if overlaps(*match.span()):
                    continue

                value = match.group()

                normalized = normalize_indicator(indicator_type, value)

                if normalized is None:
                    continue

                add_indicator(indicator_type, value)

                occupied.append(match.span())

        if "@" in text:
            from app.agents.payment import extract_vpas

            for vpa in extract_vpas(text[:50000]):
                add_indicator("upi", vpa)
        return results
