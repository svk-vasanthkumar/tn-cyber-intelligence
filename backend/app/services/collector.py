"""Controlled, SSRF-safe, resource-limited website collector for B(d).

Disabled by default until TN_EXTERNAL_COLLECTION_ENABLED=1 is explicitly set.
Never submits forms, credentials, payments or personal info, never downloads files,
and never bypasses CAPTCHA, login walls or access restrictions.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import re
import socket
import threading
from datetime import UTC, datetime
from html.parser import HTMLParser
from ipaddress import ip_address, ip_network
from typing import Callable
from urllib.parse import urljoin, urlsplit

import httpx
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.agents.extraction_agent import ExtractionAgent
from app.agents.payment import decode_png
from app.agents.website import Snapshot
from app.core.config import (
    browser_collection_enabled,
    browser_concurrency,
    collection_max_bytes,
    collection_max_redirects,
    collection_timeout_seconds,
    external_collection_enabled,
)
from app.models.intelligence import CollectionJob
from app.services.blacklist_service import cache_get, cache_set

log = logging.getLogger(__name__)

_HTTP_SEM = threading.BoundedSemaphore(2)
_BROWSER_SEM = threading.BoundedSemaphore(browser_concurrency())
_EXTRACTOR = ExtractionAgent()

BLOCKED_EXTRA_NETWORKS = (
    ip_network("100.64.0.0/10"),  # CGNAT RFC 6598
)
DOC_NETWORKS = (
    ip_network("192.0.2.0/24"),
    ip_network("198.51.100.0/24"),
    ip_network("203.0.113.0/24"),
    ip_network("2001:db8::/32"),
)


class SSRFBlockedError(ValueError):
    pass


class DNSLookupError(ValueError):
    pass


def _is_ip_allowed(raw_ip: str, *, allow_test_nets: bool = False) -> tuple[bool, str]:
    ip = ip_address(raw_ip)
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    if any(ip in net for net in DOC_NETWORKS):
        return (allow_test_nets, "documentation")
    if any(ip in net for net in BLOCKED_EXTRA_NETWORKS):
        return (False, "cgnat")
    for prop in (
        "unspecified",
        "loopback",
        "link_local",
        "multicast",
        "reserved",
        "private",
    ):
        if getattr(ip, "is_" + prop):
            return (False, prop)
    return (True, "public")


def default_resolver(host: str) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise DNSLookupError(f"DNS lookup failed for {host}") from exc
    ips = sorted({info[4][0] for info in infos if info and info[4]})
    if not ips:
        raise DNSLookupError(f"No IP addresses resolved for {host}")
    return ips


def validate_public_url(
    url: str,
    *,
    resolver: Callable[[str], list[str]] | None = None,
    allow_test_nets: bool = False,
) -> tuple[str, list[str]]:
    """Validate URL syntax and verify all resolved destination IPs are public."""
    if not isinstance(url, str) or not url.strip() or len(url) > 4096:
        raise ValueError("Invalid URL")
    if re.search(r"[\s\\\x00-\x1f]", url):
        raise ValueError("Control characters or whitespace in URL")
    parsed = urlsplit(url)
    if parsed.scheme.lower() not in ("http", "https"):
        raise SSRFBlockedError(f"Scheme '{parsed.scheme}' is not allowed")
    if parsed.username is not None or parsed.password is not None:
        raise SSRFBlockedError("Userinfo credentials in URL are forbidden")
    host = parsed.hostname
    if not host:
        raise ValueError("Missing hostname")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Invalid port") from exc
    if port == 0:
        raise ValueError("Port 0 is invalid")

    try:
        ip_address(host)
        resolved = [host]
    except ValueError:
        fn = resolver or default_resolver
        resolved = fn(host)

    for raw_ip in resolved:
        ok, reason = _is_ip_allowed(raw_ip, allow_test_nets=allow_test_nets)
        if not ok:
            raise SSRFBlockedError(f"Blocked destination IP ({reason})")
    return host.lower(), resolved


class _TextAndQRParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip = 0
        self.text_parts: list[str] = []
        self.data_qr_pngs: list[str] = []
        self.payment_hints: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style", "noscript"):
            self._skip += 1
        a = {k: v or "" for k, v in attrs}
        if tag == "img":
            src = a.get("src", "")
            alt = a.get("alt", "").lower()
            if src.lower().startswith("data:image/png;base64,"):
                b64 = src.split(",", 1)[1].strip()
                if len(b64) <= 400000 and (
                    "qr" in alt
                    or "upi" in alt
                    or "pay" in alt
                    or len(self.data_qr_pngs) < 5
                ):
                    self.data_qr_pngs.append(b64)
        if tag in ("form", "input", "button"):
            blob = " ".join(a.values()).lower()
            for term in (
                "upi",
                "qr",
                "razorpay",
                "paytm",
                "phonepe",
                "card",
                "cvv",
                "netbanking",
                "neft",
                "imps",
                "rtgs",
            ):
                if term in blob:
                    self.payment_hints.add(term)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style", "noscript") and self._skip > 0:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if self._skip == 0:
            stripped = " ".join(data.split())
            if stripped:
                self.text_parts.append(stripped)


def _classify_page_failure(
    http_status: int | None, visible_text: str, html: str
) -> str | None:
    lower = f"{visible_text}\n{html[:4000]}".lower()
    if http_status == 401:
        return "login_required"
    if http_status == 403:
        if any(
            k in lower
            for k in (
                "captcha",
                "verify you are human",
                "recaptcha",
                "hcaptcha",
                "turnstile",
            )
        ):
            return "captcha_detected"
        return "access_denied"
    if http_status == 451:
        return "geo_blocked"
    if http_status in (404, 410):
        return "unavailable"
    if http_status is not None and http_status >= 500:
        return "unavailable"
    if any(
        k in lower
        for k in ("recaptcha", "hcaptcha", "cf-turnstile", "verify you are human")
    ):
        return "captcha_detected"
    if any(
        k in lower
        for k in ("account suspended", "has been suspended", "user not found")
    ):
        return "suspended_account"
    if any(k in lower for k in ("this account is private", "private profile")):
        return "private_profile"
    if any(
        k in lower
        for k in ("not available in your country", "geo-restricted", "geo blocked")
    ):
        return "geo_blocked"
    if any(
        k in lower
        for k in ("domain has expired", "this domain is expired", "domain expired")
    ):
        return "expired_domain"
    if any(
        k in lower
        for k in ("sign in to continue", "log in to continue", "login required")
    ):
        return "login_required"
    return None


def _find_headless_browser() -> str | None:
    import os
    import shutil

    for name in ("chromium", "chrome", "msedge"):
        found = shutil.which(name)
        if found:
            return found
    for path in (
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ):
        if os.path.isfile(path):
            return path
    return None


def _capture_screenshot_if_enabled(url: str) -> tuple[bytes | None, str]:
    """Opt-in isolated headless Edge/Chrome capture. Disabled by default; never downloads browsers."""
    if not browser_collection_enabled():
        return None, "disabled"
    browser = _find_headless_browser()
    if not browser:
        return None, "browser_unavailable"
    if not _BROWSER_SEM.acquire(blocking=False):
        return None, "busy"
    import shutil
    import subprocess
    import tempfile
    from pathlib import Path

    tmp = Path(tempfile.mkdtemp(prefix="tnci-shot-"))
    try:
        out_png = tmp / "shot.png"
        profile = tmp / "profile"
        profile.mkdir()
        cmd = [
            browser,
            "--headless=new",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            "--disable-default-apps",
            "--disable-component-update",
            "--disable-sync",
            "--disable-translate",
            "--disable-background-networking",
            "--disable-features=DownloadBubble,DownloadBubbleV2,TranslateUI",
            "--mute-audio",
            "--incognito",
            "--disable-popup-blocking",
            "--window-size=1280,720",
            f"--user-data-dir={profile}",
            f"--screenshot={out_png}",
            url,
        ]
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
            else:
                proc.kill()
            proc.wait(timeout=5)
            return None, "timeout"
        if out_png.is_file():
            raw = out_png.read_bytes()
            if 0 < len(raw) <= 4 * 1024 * 1024 and raw.startswith(b"\x89PNG\r\n\x1a\n"):
                return raw, "captured"
        return None, "capture_failed"
    except OSError:
        return None, "browser_error"
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        _BROWSER_SEM.release()


def _parse_collected_html(final_url: str, html: str) -> dict:
    snap = Snapshot(final_url)
    snap.feed(html)
    snap.close()

    tp = _TextAndQRParser()
    tp.feed(html)
    tp.close()

    visible_text = " ".join(tp.text_parts)[:20000]
    extracted = _EXTRACTOR.extract(f"{final_url}\n{visible_text[:30000]}\n{html[:20000]}")
    contacts = [
        {
            "indicator_type": i["indicator_type"],
            "normalized_value": i["normalized_value"],
        }
        for i in extracted
        if i["indicator_type"]
        in {
            "email",
            "phone",
            "upi",
            "payment_link",
            "instagram_handle",
            "facebook_profile",
            "telegram_handle",
            "whatsapp_link",
            "bitcoin_candidate",
            "ethereum_candidate",
        }
    ]
    qr_decoded = []
    qr_pngs_raw: list[bytes] = []
    for b64 in tp.data_qr_pngs[:5]:
        try:
            payload_text = decode_png(b64)
            raw = base64.b64decode(b64, validate=True)
            qr_pngs_raw.append(raw)
            qr_decoded.append(
                {
                    "text": payload_text[:1000],
                    "sha256": hashlib.sha256(raw).hexdigest(),
                    "size": len(raw),
                }
            )
        except Exception:
            continue

    return {
        "title": snap.metadata.get("title"),
        "metadata": snap.metadata,
        "forms": snap.forms,
        "flags": sorted(snap.flags),
        "login_detected": "login" in snap.flags or "password_field" in snap.flags,
        "payment_elements": sorted(
            tp.payment_hints
            | ({"payment_form"} if "payment_form" in snap.flags else set())
        ),
        "visible_text": visible_text,
        "contact_details": contacts,
        "qr_decoded": qr_decoded,
        "_qr_png_bytes": qr_pngs_raw,
    }


def collect_website(
    url: str,
    *,
    db: Session | None = None,
    transport: httpx.BaseTransport | None = None,
    resolver: Callable[[str], list[str]] | None = None,
    allow_test_nets: bool = False,
    bypass_enabled_flag: bool = False,
    use_cache: bool = True,
) -> dict:
    """Safely collect an authorised public URL with SSRF/redirect/size/concurrency limits."""
    ts = datetime.now(UTC).isoformat()
    base_result = {
        "original_url": url,
        "final_url": None,
        "http_status": None,
        "redirect_chain": [],
        "accessed_at": ts,
        "status": "disabled",
        "failure_reason": None,
        "title": None,
        "visible_text": "",
        "html": None,
        "html_sha256": None,
        "metadata": {},
        "forms": 0,
        "flags": [],
        "login_detected": False,
        "payment_elements": [],
        "contact_details": [],
        "qr_decoded": [],
        "screenshot_status": "disabled",
        "screenshot_sha256": None,
        "cached": False,
        "source": "controlled_collector",
    }

    if not bypass_enabled_flag and not external_collection_enabled():
        base_result["failure_reason"] = "external_collection_disabled"
        return base_result

    if use_cache and db is not None and transport is None:
        cached = cache_get(db, "website", url)
        if cached is not None:
            data = dict(cached["payload"])
            data["cached"] = True
            return data

    try:
        current_url = url
        validate_public_url(
            current_url, resolver=resolver, allow_test_nets=allow_test_nets
        )
    except SSRFBlockedError as exc:
        base_result.update(status="ssrf_blocked", failure_reason=str(exc))
        return base_result
    except DNSLookupError as exc:
        base_result.update(status="dns_failure", failure_reason=str(exc))
        return base_result
    except ValueError as exc:
        base_result.update(status="invalid_url", failure_reason=str(exc))
        return base_result

    if not _HTTP_SEM.acquire(timeout=2.0):
        base_result.update(status="busy", failure_reason="collection_concurrency_limit")
        return base_result

    try:
        timeout = collection_timeout_seconds()
        max_bytes = collection_max_bytes()
        max_hops = collection_max_redirects()
        redirects: list[dict] = []

        client_kwargs = {
            "follow_redirects": False,
            "timeout": httpx.Timeout(timeout),
            "trust_env": False,
            "headers": {
                "User-Agent": "TNCyberIntelligence-AuthorizedCollector/1.0",
                "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9",
            },
        }
        if transport is not None:
            client_kwargs["transport"] = transport

        with httpx.Client(**client_kwargs) as client:
            for hop in range(max_hops + 1):
                try:
                    validate_public_url(
                        current_url,
                        resolver=resolver,
                        allow_test_nets=allow_test_nets,
                    )
                except SSRFBlockedError as exc:
                    base_result.update(
                        final_url=current_url,
                        redirect_chain=redirects,
                        status="ssrf_blocked",
                        failure_reason=str(exc),
                    )
                    return base_result
                except DNSLookupError as exc:
                    base_result.update(
                        final_url=current_url,
                        redirect_chain=redirects,
                        status="dns_failure",
                        failure_reason=str(exc),
                    )
                    return base_result

                try:
                    with client.stream("GET", current_url) as resp:
                        if resp.status_code in (301, 302, 303, 307, 308):
                            loc = resp.headers.get("location")
                            if not loc:
                                base_result.update(
                                    final_url=current_url,
                                    http_status=resp.status_code,
                                    redirect_chain=redirects,
                                    status="unavailable",
                                    failure_reason="redirect_without_location",
                                )
                                return base_result
                            if hop >= max_hops:
                                base_result.update(
                                    final_url=current_url,
                                    http_status=resp.status_code,
                                    redirect_chain=redirects,
                                    status="too_many_redirects",
                                    failure_reason=f"Exceeded {max_hops} redirects",
                                )
                                return base_result
                            next_url = urljoin(current_url, loc)
                            redirects.append(
                                {
                                    "from_url": current_url,
                                    "to_url": next_url,
                                    "status_code": resp.status_code,
                                }
                            )
                            current_url = next_url
                            continue

                        disp = resp.headers.get("content-disposition", "").lower()
                        ctype = resp.headers.get("content-type", "").lower()
                        if "attachment" in disp:
                            base_result.update(
                                final_url=current_url,
                                http_status=resp.status_code,
                                redirect_chain=redirects,
                                status="download_blocked",
                                failure_reason="File downloads are disabled",
                            )
                            return base_result
                        if ctype and not any(
                            allowed in ctype
                            for allowed in (
                                "text/html",
                                "application/xhtml",
                                "text/plain",
                            )
                        ):
                            base_result.update(
                                final_url=current_url,
                                http_status=resp.status_code,
                                redirect_chain=redirects,
                                status="unsupported_content_type",
                                failure_reason=ctype[:120],
                            )
                            return base_result

                        chunks: list[bytes] = []
                        total = 0
                        for chunk in resp.iter_bytes():
                            total += len(chunk)
                            if total > max_bytes:
                                base_result.update(
                                    final_url=current_url,
                                    http_status=resp.status_code,
                                    redirect_chain=redirects,
                                    status="too_large",
                                    failure_reason=f"Response exceeded {max_bytes} bytes",
                                )
                                return base_result
                            chunks.append(chunk)

                        raw_body = b"".join(chunks)
                        html = raw_body.decode(resp.encoding or "utf-8", errors="replace")
                        parsed = _parse_collected_html(current_url, html)
                        qr_bytes = parsed.pop("_qr_png_bytes", [])
                        failure = _classify_page_failure(
                            resp.status_code, parsed["visible_text"], html
                        )
                        shot_bytes, shot_status = _capture_screenshot_if_enabled(
                            current_url
                        )

                        result = {
                            **base_result,
                            "final_url": current_url,
                            "http_status": resp.status_code,
                            "redirect_chain": redirects,
                            "status": failure or "collected",
                            "failure_reason": failure,
                            "html": html[:250000],
                            "html_sha256": hashlib.sha256(raw_body).hexdigest(),
                            "screenshot_status": shot_status,
                            "screenshot_sha256": hashlib.sha256(shot_bytes).hexdigest()
                            if shot_bytes
                            else None,
                            **parsed,
                        }
                        if use_cache and db is not None and transport is None:
                            cache_set(
                                db,
                                "website",
                                url,
                                result,
                                source="controlled_collector",
                                status=result["status"],
                            )
                        if qr_bytes or shot_bytes:
                            result["_binary_evidence"] = {
                                "qr_pngs": qr_bytes,
                                "screenshot_png": shot_bytes,
                            }
                        return result

                except httpx.TimeoutException:
                    base_result.update(
                        final_url=current_url,
                        redirect_chain=redirects,
                        status="timeout",
                        failure_reason="request_timeout",
                    )
                    return base_result
                except httpx.HTTPError as exc:
                    base_result.update(
                        final_url=current_url,
                        redirect_chain=redirects,
                        status="unavailable",
                        failure_reason=type(exc).__name__,
                    )
                    return base_result
    finally:
        _HTTP_SEM.release()

    return base_result


def create_job(
    db: Session, *, kind: str, target: str, actor: str, case_id: str | None = None
) -> CollectionJob:
    job = CollectionJob(
        kind=kind, target=target, case_id=case_id, status="queued", created_by=actor
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def cancel_job(db: Session, job_id: str) -> CollectionJob | None:
    row = db.get(CollectionJob, job_id)
    if not row:
        return None
    db.execute(
        update(CollectionJob)
        .where(
            CollectionJob.id == job_id,
            CollectionJob.status.in_(["queued", "running"]),
        )
        .values(status="cancelled")
    )
    db.commit()
    db.refresh(row)
    return row


def recover_interrupted_jobs(db: Session) -> int:
    """Mark stale running collection jobs as failed after unclean shutdown."""
    stale = list(
        db.scalars(select(CollectionJob).where(CollectionJob.status == "running"))
    )
    for job in stale:
        job.status = "failed"
        job.error = "Interrupted by server restart"
    if stale:
        db.commit()
        log.warning("recovered_interrupted_jobs count=%d", len(stale))
    return len(stale)
