
import re
import ipaddress

from urllib.parse import urlsplit, urlunsplit


def normalize_indicator(
    indicator_type: str,
    value: str
) -> str | None:

    value = value.strip()

    if not value:
        return None

    try:
        if indicator_type in {
            "url",
            "social_profile",
            "messaging_link"
        }:
            value = value.rstrip(".,;!?)]}")

            parsed = urlsplit(value)

            if parsed.scheme.lower() not in {
                "http", "https"
            }:
                return None

            if not parsed.hostname:
                return None

            host = parsed.hostname.lower()

            if ":" in host:
                host = f"[{host}]"

            port = parsed.port

            if port:
                host = f"{host}:{port}"

            if "@" in parsed.netloc:
                userinfo = parsed.netloc.rsplit("@", 1)[0]
                host = f"{userinfo}@{host}"

            return urlunsplit((
                parsed.scheme.lower(),
                host,
                parsed.path or "/",
                parsed.query,
                parsed.fragment
            ))

        if indicator_type == "domain":
            return value.lower().rstrip(".")

        if indicator_type == "email":
            local, domain = value.rsplit("@", 1)
            return f"{local}@{domain.lower()}"

        if indicator_type == "upi":
            return value.lower()

        if indicator_type == "phone":
            digits = re.sub(r"\D", "", value)

            if len(digits) == 12 and digits.startswith("91"):
                return f"+{digits}"

            if len(digits) == 10:
                return f"+91{digits}"

            return None

        if indicator_type == "ip_address":
            return str(ipaddress.ip_address(value))

        if indicator_type == "ethereum_candidate":
            return value.lower()

        if indicator_type == "bitcoin_candidate":
            return value

        if indicator_type == "instagram_handle":
            return value.lstrip("@").strip("/").lower() or None

        if indicator_type == "telegram_handle":
            return value.lstrip("@").strip("/").lower() or None

        if indicator_type == "facebook_profile":
            return value.strip("/").lower() or None

        if indicator_type == "whatsapp_link":
            return value.rstrip(".,;!?)]}").lower() or None

        if indicator_type == "payment_link":
            cleaned = value.rstrip(".,;!?)]}")
            if cleaned.lower().startswith("upi://"):
                return cleaned
            parsed = urlsplit(cleaned)
            if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
                return None
            return urlunsplit((
                parsed.scheme.lower(),
                parsed.hostname.lower(),
                parsed.path or "/",
                parsed.query,
                "",
            ))

        return value

    except (ValueError, UnicodeError):
        return None
