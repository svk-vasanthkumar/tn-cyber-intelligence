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


class PaymentResult(Observation):
    identifiers: dict[str, str]
    wallet_checks: dict[str, str]
    keywords: list[str]
    uri_count: int
    occurrences: dict[str, int]
    account_verified: None = None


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
    text = data.text + ("\n" + decode_png(data.qr_png) if data.qr_png else "")
    flags = set()
    matches = []
    uris = re.findall(r"upi://pay\?[^\s<>]+", text, re.I)
    for uri in uris:
        try:
            payees = parse_qs(urlsplit(uri).query, max_num_fields=50).get("pa", [])
            if len(payees) != 1 or not VPA.fullmatch(payees[0]):
                raise ValueError
            matches.append(payees[0].lower())
        except ValueError:
            flags.add("invalid_payment_uri")
    plain = re.sub(r"upi://pay\?[^\s<>]+", " ", text, flags=re.I)
    matches.extend(m.group().lower() for m in VPA.finditer(plain))
    from collections import Counter

    counts = Counter(matches)
    if any(n > 1 for n in counts.values()):
        flags.add("repeated_mention")
    ids = {
        v: v.split("@")[1] if v.split("@")[1] in PROVIDERS else "unknown"
        for v in counts
    }
    wallets = {
        m.group(): checksum(m.group())
        for kind in ("bitcoin_candidate", "ethereum_candidate")
        for m in PATTERNS[kind].finditer(text)
    }
    words = sorted(set(KEYWORDS.findall(text.lower())))
    if any(term in words for term in ("advance fee", "முன்பணம்", "munpanam")):
        flags.add("advance_fee")
    return PaymentResult(
        source="submitted text/QR",
        identifiers=ids,
        occurrences=dict(counts),
        keywords=words,
        uri_count=len(uris),
        wallet_checks=wallets,
        flags=sorted(flags),
        unknown=["account ownership"],
    )
