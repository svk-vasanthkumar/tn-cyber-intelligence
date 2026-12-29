import base64
import hashlib
import io
import os
import re
from urllib.parse import parse_qs, urlsplit

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.agents.website import Observation
from app.utils.patterns import PATTERNS

router = APIRouter(prefix="/analysis", tags=["Offline analysis"])
VPA = re.compile(
    r"(?<![\w@.-])[a-z0-9][a-z0-9._-]{1,99}@[a-z][a-z0-9]{1,31}(?![\w-]|\.\w)",
    re.I | re.ASCII,
)
PROVIDERS = set(
    os.getenv(
        "TN_UPI_HANDLES",
        "upi,ybl,ibl,axl,paytm,okaxis,okhdfcbank,okicici,oksbi,apl,sbi,icici,hdfcbank,axisbank",
    )
    .lower()
    .split(",")
)
KEYWORDS = re.compile(
    r"\b(?:upi|refund|payment|transfer|deposit|advance fee|munpanam|qr code|wallet|crypto|pay)\b|பணம்|கட்டணம்|முன்பணம்",
    re.I,
)


class Payment(BaseModel):
    text: str = Field(max_length=50000, default="")
    qr_png: str | None = Field(None, max_length=400000)
    site_url: str | None = Field(None, max_length=4096)
    html: str | None = Field(None, max_length=250000)
    qr_images: list[str] = Field(default_factory=list, max_length=5)


class PaymentResult(Observation):
    identifiers: dict[str, str]
    wallet_checks: dict[str, str]
    keywords: list[str]
    uri_count: int
    occurrences: dict[str, int]
    account_verified: None = None
    payment_methods: list[str] = []
    gateway_domains: list[str] = []
    beneficiaries: list[str] = []
    payment_links: list[str] = []
    observed_evidence: list[str] = []
    suspected_findings: list[str] = []


GATEWAY_HOSTS = (
    "razorpay.com",
    "rzp.io",
    "paytm.com",
    "paytm.me",
    "phonepe.com",
    "phon.pe",
    "cashfree.com",
    "ccavenue.com",
    "billdesk.com",
    "payu.in",
    "stripe.com",
    "paypal.com",
    "paypal.me",
    "instamojo.com",
)

METHOD_PATTERNS: dict[str, re.Pattern] = {
    "upi": re.compile(r"\bupi\b|upi://pay", re.IGNORECASE),
    "upi_qr": re.compile(r"\bqr\s*(?:code|pay|scan)?\b", re.IGNORECASE),
    "bank_transfer": re.compile(r"\bbank\s+transfer\b|\bifsc\b|\baccount\s+number\b", re.IGNORECASE),
    "imps": re.compile(r"\bimps\b", re.IGNORECASE),
    "neft": re.compile(r"\bneft\b", re.IGNORECASE),
    "rtgs": re.compile(r"\brtgs\b", re.IGNORECASE),
    "card": re.compile(r"\b(?:credit\s+card|debit\s+card|cvv|card\s+number)\b", re.IGNORECASE),
    "net_banking": re.compile(r"\bnet\s*-?\s*banking\b|\binternet\s+banking\b", re.IGNORECASE),
    "payment_gateway": re.compile(
        r"\b(?:razorpay|paytm|phonepe|cashfree|ccavenue|billdesk|payu|stripe|paypal|instamojo)\b",
        re.IGNORECASE,
    ),
    "wallet": re.compile(r"\b(?:wallet|gpay|google\s*pay|amazon\s*pay|mobikwik|freecharge)\b", re.IGNORECASE),
    "crypto": re.compile(r"\b(?:crypto|bitcoin|btc|ethereum|eth|usdt|binance|tether)\b", re.IGNORECASE),
    "gift_card": re.compile(r"\b(?:gift\s*card|google\s*play\s*card|amazon\s*gift|apple\s*gift)\b", re.IGNORECASE),
    "voucher": re.compile(r"\b(?:voucher|redeem\s*code|e-?voucher)\b", re.IGNORECASE),
    "payment_link": re.compile(r"upi://pay\?|https?://(?:paytm\.me|razorpay\.me|rzp\.io|phon\.pe|paypal\.me)/", re.IGNORECASE),
    "international_payment": re.compile(r"\b(?:swift|wire\s+transfer|western\s+union|moneygram|iban|paypal)\b", re.IGNORECASE),
}


def checksum(wallet: str) -> str:
    if wallet.startswith(("0x", "bc1")):
        return "unchecked candidate"
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    number = 0
    try:
        for ch in wallet:
            number = number * 58 + alphabet.index(ch)
    except ValueError:
        return "invalid Base58Check"
    raw = b"\0" * (len(wallet) - len(wallet.lstrip("1"))) + number.to_bytes(
        (number.bit_length() + 7) // 8
    )
    digest = hashlib.sha256(hashlib.sha256(raw[:-4]).digest()).digest()
    return (
        "valid Base58Check"
        if len(raw) == 25 and raw[0] in (0, 5) and digest[:4] == raw[-4:]
        else "invalid Base58Check"
    )


def extract_vpas(text: str) -> list[str]:
    """Extract normalized candidate UPI VPAs without running wallet/keyword scans."""
    matches: list[str] = []
    for uri in re.findall(r"upi://pay\?[^\s<>]+", text, re.IGNORECASE):
        try:
            payees = parse_qs(urlsplit(uri).query, max_num_fields=50).get("pa", [])
            if len(payees) == 1 and VPA.fullmatch(payees[0]):
                matches.append(payees[0].lower())
        except ValueError:
            continue
    plain = re.sub(r"upi://pay\?[^\s<>]+", " ", text, flags=re.IGNORECASE)
    matches.extend(m.group().lower() for m in VPA.finditer(plain))
    return matches


def decode_png(value: str) -> str:
    import zxingcpp
    from PIL import Image

    try:
        with Image.open(
            io.BytesIO(base64.b64decode(value, validate=True)), formats=["PNG"]
        ) as image:
            if image.width * image.height > 1000000:
                raise ValueError
            results = zxingcpp.read_barcodes(
                image.convert("L"), formats=zxingcpp.BarcodeFormat.QRCode
            )
            if len(results) == 1:
                return results[0].text
    except (OSError, ValueError, Image.DecompressionBombError, RuntimeError):
        pass
    raise HTTPException(422, "Expected one readable QR in a small PNG")


@router.post("/payment")
def analyze_payment(data: Payment) -> PaymentResult:
    qr_texts: list[str] = []
    if data.qr_png:
        qr_texts.append(decode_png(data.qr_png))
    for extra_qr in data.qr_images[:5]:
        qr_texts.append(decode_png(extra_qr))

    combined_parts = [data.text]
    if data.html:
        combined_parts.append(data.html[:250000])
    combined_parts.extend(qr_texts)
    text = "\n".join(p for p in combined_parts if p)

    flags: set[str] = set()
    observed: list[str] = []
    suspected: list[str] = []
    matches: list[str] = []
    beneficiaries: set[str] = set()

    uris = re.findall(r"upi://pay\?[^\s<>\"']+", text, re.IGNORECASE)
    for uri in uris:
        try:
            qs = parse_qs(urlsplit(uri).query, max_num_fields=50)
            payees = qs.get("pa", [])
            if len(payees) != 1 or not VPA.fullmatch(payees[0]):
                raise ValueError
            matches.append(payees[0].lower())
            for pn in qs.get("pn", []):
                clean_pn = pn.strip()[:120]
                if clean_pn:
                    beneficiaries.add(clean_pn)
        except ValueError:
            flags.add("invalid_payment_uri")
            suspected.append("invalid_payment_uri")
    plain = re.sub(r"upi://pay\?[^\s<>\"']+", " ", text, flags=re.IGNORECASE)
    matches.extend(m.group().lower() for m in VPA.finditer(plain))
    from collections import Counter

    counts = Counter(matches)
    if any(n > 1 for n in counts.values()):
        flags.add("repeated_mention")
    if len(counts) >= 2:
        flags.add("multiple_payment_identifiers")
        suspected.append("multiple_payment_identifiers")

    ids = {
        v: v.split("@")[1] if v.split("@")[1] in PROVIDERS else "unknown"
        for v in counts
    }
    if ids:
        observed.append("payment_identifiers_present")
    if qr_texts:
        observed.append("qr_payload_decoded")

    wallets = {
        m.group(): checksum(m.group())
        for kind in ("bitcoin_candidate", "ethereum_candidate")
        for m in PATTERNS[kind].finditer(text)
    }
    if wallets:
        observed.append("crypto_candidates_present")

    words = sorted(set(KEYWORDS.findall(text.lower())))
    if any(term in words for term in ("advance fee", "முன்பணம்", "munpanam")):
        flags.add("advance_fee")
        suspected.append("advance_fee")

    methods = sorted(k for k, pat in METHOD_PATTERNS.items() if pat.search(text))
    if qr_texts and "upi_qr" not in methods:
        methods.append("upi_qr")
    if wallets and "crypto" not in methods:
        methods.append("crypto")
    if methods:
        methods = sorted(set(methods))
        observed.append("payment_methods_detected")

    # Detect gateway domains & payment links
    urls_found = [u.rstrip(".,;!?)]}") for u in PATTERNS["url"].findall(text)]
    gateway_domains: set[str] = set()
    pay_links: set[str] = set(uris)
    for u in urls_found:
        host = (urlsplit(u).hostname or "").lower()
        if any(host == g or host.endswith("." + g) for g in GATEWAY_HOSTS):
            gateway_domains.add(host)
            pay_links.add(u)
            observed.append("gateway_domain_observed")

    # Observable red flags (suspected, never proof of illegality)
    if any(m in methods for m in ("gift_card", "voucher", "crypto")):
        flags.add("anonymous_transfer_indicator")
        suspected.append("anonymous_transfer_indicator")

    if data.site_url:
        site_host = (urlsplit(data.site_url).hostname or "").lower()
        site_base = ".".join(site_host.split(".")[-2:]) if site_host else ""
        if gateway_domains and site_host:
            if not any(g == site_host or g.endswith("." + site_base) for g in gateway_domains):
                flags.add("gateway_domain_mismatch")
                suspected.append("gateway_domain_mismatch")
        if data.html and re.search(
            r"window\.location|location\.href|http-equiv\s*=\s*['\"]?refresh",
            data.html,
            re.IGNORECASE,
        ) and pay_links:
            flags.add("suspicious_payment_redirect")
            suspected.append("suspicious_payment_redirect")
        if beneficiaries and site_base:
            token = site_base.split(".")[0]
            if len(token) >= 4 and not any(token in b.lower() for b in beneficiaries):
                flags.add("unrelated_beneficiary")
                suspected.append("unrelated_beneficiary")

    return PaymentResult(
        source="submitted text/QR/website",
        identifiers=ids,
        occurrences=dict(counts),
        keywords=words,
        uri_count=len(uris),
        wallet_checks=wallets,
        flags=sorted(flags),
        unknown=["account ownership", "gateway authorization", "merchant legitimacy"],
        payment_methods=methods,
        gateway_domains=sorted(gateway_domains),
        beneficiaries=sorted(beneficiaries),
        payment_links=sorted(pay_links)[:50],
        observed_evidence=sorted(set(observed)),
        suspected_findings=sorted(set(suspected)),
    )
