import hashlib
import re
from datetime import UTC, datetime
from html.parser import HTMLParser
from ipaddress import ip_address
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit

import idna
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(prefix="/analysis", tags=["Offline analysis"])


class Website(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(max_length=4096)
    html: str | None = Field(None, max_length=250000)


class Observation(BaseModel):
    source: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))
    flags: list[str] = []
    unknown: list[str] = []


class SiteResult(Observation):
    normalized_url: str
    host: str
    https: bool
    tls_verified: None = None
    keywords: list[str]
    metadata: dict[str, str]
    forms: int
    html_sha256: str | None


def address(host: str) -> str:
    try:
        return str(ip_address(host))
    except ValueError:
        if re.fullmatch(r"[\d.]+", host):
            raise
        return idna.encode(host.rstrip("."), uts46=True, std3_rules=True).decode()


class Snapshot(HTMLParser):
    def __init__(self, url: str):
        super().__init__()
        self.url = url
        self.base = url
        self.flags = set()
        self.metadata = {}
        self.title = False
        self.forms = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: v or "" for k, v in attrs}
        if tag == "title":
            self.title = True
        if tag == "base" and a.get("href"):
            self.base = urljoin(self.url, a["href"])
        if tag == "meta":
            key = a.get("name", "").lower()
            if key in ("description", "keywords"):
                self.metadata[key] = a.get("content", "")[:500]
            if a.get("http-equiv", "").lower() == "refresh":
                self.flags.add("meta_refresh")
        if tag == "form":
            self.forms += 1
        action = a.get("formaction") or (a.get("action") if tag == "form" else None)
        if action:
            target = urlsplit(urljoin(self.base, action))
            origin = urlsplit(self.url)
            t_port = target.port or {"https": 443, "http": 80}.get(target.scheme)
            o_port = origin.port or {"https": 443, "http": 80}.get(origin.scheme)
            if (
                target.scheme != origin.scheme
                or (target.hostname or "").lower() != (origin.hostname or "").lower()
                or t_port != o_port
            ):
                self.flags.add("external_action")
        if tag in ("input", "form", "button"):
            fields = " ".join(
                a.get(k, "") for k in ("type", "name", "autocomplete", "id", "action")
            ).lower()
            if "password" in fields:
                self.flags.update(["password_field", "login"])
            if re.search("username|login|sign-in", fields):
                self.flags.add("login")
            if re.search("card|cc-number|cvv|upi|payment", fields):
                self.flags.add("payment_form")

    def handle_data(self, data: str) -> None:
        if self.title:
            self.metadata["title"] = data[:250]
        if self.lasttag == "script" and re.search(
            r"location\s*(?:\.replace|\.href\s*=|=)", data
        ):
            self.flags.add("script_redirect_hint")

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self.title = False
        if tag == "script":
            self.lasttag = ""


@router.post("/website")
def inspect_site(data: Website) -> SiteResult:
    try:
        p = urlsplit(data.url)
        if (
            p.scheme not in ("http", "https")
            or not p.hostname
            or re.search(r"[\s\\\x00-\x1f]", data.url)
            or p.port == 0
            or re.search(r"%(?![a-fA-F0-9]{2})", data.url)
        ):
            raise ValueError
        host = address(p.hostname)
        net = f"[{host}]" if ":" in host else host
        if p.port and p.port != {"https": 443, "http": 80}[p.scheme]:
            net += f":{p.port}"
        url = urlunsplit((p.scheme, net, p.path or "/", p.query, p.fragment))
        doc = Snapshot(url)
        if data.html is not None:
            doc.feed(data.html)
            doc.close()
    except (ValueError, UnicodeError, AssertionError):
        raise HTTPException(422, "Invalid URL or snapshot") from None
    words = sorted(
        set(
            re.findall(
                "login|verify|kyc|refund|reward|password|urgent", unquote(url).lower()
            )
        )
    )
    try:
        ip_address(host)
        doc.flags.add("ip_host")
    except ValueError:
        if host.count(".") >= 4:
            doc.flags.add("deep_host")
    for key, found in {
        "userinfo": p.username is not None,
        "http_only": p.scheme == "http",
        "punycode": "xn--" in host,
        "encoded": re.search("%[a-fA-F0-9]{2}", data.url),
        "long_url": len(data.url) > 200,
        "url_keywords": words,
    }.items():
        if found:
            doc.flags.add(key)
    return SiteResult(
        source="submitted URL",
        normalized_url=url,
        host=host,
        https=p.scheme == "https",
        keywords=words,
        metadata=doc.metadata,
        forms=doc.forms,
        flags=sorted(doc.flags),
        html_sha256=hashlib.sha256(data.html.encode()).hexdigest()
        if data.html is not None
        else None,
        unknown=["TLS"] + ([] if data.html is not None else ["HTML"]),
    )
