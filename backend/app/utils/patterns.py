
import re


PATTERNS = {
    "url": re.compile(
        r"https?://[^\s<>\"']+",
        re.IGNORECASE
    ),

    "email": re.compile(
        r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}\b"
    ),

    "domain": re.compile(
        r"\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}"
        r"[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}\b"
    ),

    "phone": re.compile(
        r"(?<!\w)(?:\+91[\s-]?)?[6-9]"
        r"\d{4}[\s-]?\d{5}(?!\w)"
    ),

    "ip_address": re.compile(
        r"(?<![\w.])(?:\d{1,3}\.){3}"
        r"\d{1,3}(?![\w.])"
    ),

    "upi": re.compile(
        r"(?<![\w@.])[\w.-]{2,100}@"
        r"(?:upi|ybl|ibl|axl|paytm|okaxis|"
        r"okhdfcbank|okicici|oksbi|"
        r"apl|sbi|icici|hdfcbank|axisbank)"
        r"(?![\w.])",
        re.IGNORECASE
    ),

    "ethereum_candidate": re.compile(
        r"\b0x[a-fA-F0-9]{40}\b"
    ),

    "bitcoin_candidate": re.compile(
        r"\b(?:bc1[a-z0-9]{11,71}|"
        r"[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b"
    )
}


SOCIAL_DOMAINS = {
    "instagram.com",
    "facebook.com",
    "fb.com",
    "x.com",
    "twitter.com",
    "linkedin.com",
    "youtube.com",
    "tiktok.com"
}


MESSAGING_DOMAINS = {
    "t.me",
    "telegram.me",
    "wa.me",
    "whatsapp.com"
}
