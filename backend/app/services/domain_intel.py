"""Configurable authorised domain intelligence collector for B(e).

Disabled by default until TN_EXTERNAL_COLLECTION_ENABLED=1.
Records source, timestamp, availability and provenance for every field.
Never fabricates unavailable registrar, WHOIS, DNS, TLS, ASN or historical data.
"""

from __future__ import annotations

import hashlib
import socket
import ssl
from datetime import UTC, datetime
from typing import Callable

import httpx
from sqlalchemy.orm import Session

from app.agents.domain import Domain, analyze_domain
from app.agents.website import address
from app.core.config import collection_timeout_seconds, external_collection_enabled
from app.services.blacklist_service import cache_get, cache_set
from app.services.collector import DNSLookupError, _is_ip_allowed, default_resolver


def _parse_rdap(payload: dict, source: str) -> dict:
    events = payload.get("events") or []
    creation = expiry = None
    for ev in events:
        action = str(ev.get("eventAction", "")).lower()
        date_val = ev.get("eventDate")
        if action == "registration" and date_val:
            creation = date_val
        elif action == "expiration" and date_val:
            expiry = date_val
    ns = sorted(
        {
            str(n.get("ldhName", "")).strip().lower().rstrip(".")
            for n in (payload.get("nameservers") or [])
            if n.get("ldhName")
        }
    )
    registrar = None
    abuse_contacts: list[str] = []
    for entity in payload.get("entities") or []:
        roles = [str(r).lower() for r in (entity.get("roles") or [])]
        vcard = entity.get("vcardArray")
        if isinstance(vcard, list) and len(vcard) == 2 and isinstance(vcard[1], list):
            for entry in vcard[1]:
                if not isinstance(entry, list) or len(entry) < 4:
                    continue
                field = str(entry[0]).lower()
                val = str(entry[3]).strip()
                if "registrar" in roles and field == "fn" and val and not registrar:
                    registrar = val
                if "abuse" in roles and field in ("email", "tel") and val:
                    abuse_contacts.append(val)
    return {
        "availability": "collected",
        "source": source,
        "ldh_name": payload.get("ldhName"),
        "registrar": registrar,
        "creation_date": creation,
        "expiry_date": expiry,
        "statuses": list(payload.get("status") or []),
        "nameservers": ns,
        "abuse_contacts": sorted(set(abuse_contacts)),
    }


def _fetch_rdap_public(host: str) -> dict:
    timeout = collection_timeout_seconds()
    url = f"https://rdap.org/domain/{host}"
    with httpx.Client(
        timeout=httpx.Timeout(timeout), follow_redirects=True, trust_env=False
    ) as client:
        resp = client.get(url, headers={"Accept": "application/rdap+json"})
        if resp.status_code != 200:
            raise OSError(f"RDAP HTTP {resp.status_code}")
        return {"source": url, "payload": resp.json()}


def _fetch_tls_public(host: str, ip: str, *, allow_test_nets: bool = False) -> dict:
    ok, reason = _is_ip_allowed(ip, allow_test_nets=allow_test_nets)
    if not ok:
        raise ValueError(f"Blocked TLS target IP ({reason})")
    ctx = ssl.create_default_context()
    timeout = collection_timeout_seconds()
    with socket.create_connection((ip, 443), timeout=timeout) as sock:
        with ctx.wrap_socket(sock, server_hostname=host) as tls:
            cert = tls.getpeercert()
            der = tls.getpeercert(binary_form=True)
    issuer = dict(x[0] for x in (cert.get("issuer") or ()) if x)
    subject = dict(x[0] for x in (cert.get("subject") or ()) if x)
    sans = [v for k, v in (cert.get("subjectAltName") or ()) if k == "DNS"]
    return {
        "availability": "collected",
        "source": f"tls://{host}:443",
        "issuer": issuer.get("organizationName") or issuer.get("commonName"),
        "subject": subject.get("commonName"),
        "not_before": cert.get("notBefore"),
        "not_after": cert.get("notAfter"),
        "san_dns": sans[:50],
        "sha256_fingerprint": hashlib.sha256(der).hexdigest() if der else None,
    }


def collect_domain_intelligence(
    host_raw: str,
    *,
    db: Session | None = None,
    bypass_enabled_flag: bool = False,
    allow_test_nets: bool = False,
    use_cache: bool = True,
    rdap_fetcher: Callable[[str], dict] | None = None,
    dns_resolver: Callable[[str], dict] | None = None,
    tls_fetcher: Callable[[str, str], dict] | None = None,
    asn_fetcher: Callable[[list[str]], dict] | None = None,
    history_fetcher: Callable[[str], dict] | None = None,
) -> dict:
    """Gather authorised domain intelligence with full provenance and zero fabrication."""
    host = address(host_raw)
    ts = datetime.now(UTC).isoformat()

    if use_cache and db is not None and not any(
        (rdap_fetcher, dns_resolver, tls_fetcher, asn_fetcher, history_fetcher)
    ):
        cached = cache_get(db, "domain_intel", host)
        if cached is not None:
            data = dict(cached["payload"])
            data["cached"] = True
            return data

    if not bypass_enabled_flag and not external_collection_enabled():
        offline = analyze_domain(Domain(host=host)).model_dump(mode="json")
        return {
            "host": host,
            "collected_at": ts,
            "availability": "disabled",
            "cached": False,
            "offline_analysis": offline,
            "rdap": {"availability": "disabled", "source": None},
            "dns": {"availability": "disabled", "source": None, "records": {}},
            "tls": {"availability": "disabled", "source": None},
            "asn_hosting_cdn": {"availability": "disabled", "source": None},
            "historical_dns_ip": {"availability": "disabled", "source": None},
            "provenance": {"external_collection": "disabled"},
        }

    provenance: dict[str, str] = {}

    try:
        raw_rdap = (rdap_fetcher or _fetch_rdap_public)(host)
        rdap = _parse_rdap(raw_rdap["payload"], raw_rdap.get("source", "rdap"))
        provenance["rdap"] = rdap["source"]
    except Exception as exc:
        rdap = {"availability": "unavailable", "source": None, "error": type(exc).__name__}

    dns_records: dict[str, list[str]] = {}
    resolved_ips: list[str] = []
    try:
        if dns_resolver is not None:
            dns_out = dns_resolver(host)
            dns_records = {
                k.upper(): list(v) for k, v in (dns_out.get("records") or {}).items()
            }
            resolved_ips = sorted(
                set(dns_records.get("A", []) + dns_records.get("AAAA", []))
            )
            dns = {
                "availability": "collected",
                "source": dns_out.get("source", "dns_resolver"),
                "records": dns_records,
                "resolved_ips": resolved_ips,
                "nameservers": dns_records.get("NS", []),
                "mx": dns_records.get("MX", []),
            }
        else:
            ips = default_resolver(host)
            resolved_ips = ips
            dns_records = {
                "A": [i for i in ips if ":" not in i],
                "AAAA": [i for i in ips if ":" in i],
            }
            dns = {
                "availability": "partial",
                "source": "stdlib_getaddrinfo",
                "records": dns_records,
                "resolved_ips": resolved_ips,
                "nameservers": rdap.get("nameservers", []),
                "mx": [],
                "note": "NS/MX require an authorised DNS provider; only A/AAAA resolved via stdlib.",
            }
        provenance["dns"] = dns["source"]
    except (DNSLookupError, OSError, ValueError) as exc:
        dns = {
            "availability": "unavailable",
            "source": None,
            "records": {},
            "resolved_ips": [],
            "error": type(exc).__name__,
        }

    if resolved_ips:
        try:
            if tls_fetcher is not None:
                tls = tls_fetcher(host, resolved_ips[0])
            else:
                tls = _fetch_tls_public(
                    host, resolved_ips[0], allow_test_nets=allow_test_nets
                )
            provenance["tls"] = tls.get("source", f"tls://{host}:443")
        except Exception as exc:
            tls = {"availability": "unavailable", "source": None, "error": type(exc).__name__}
    else:
        tls = {"availability": "unavailable", "source": None, "error": "no_resolved_ip"}

    if asn_fetcher is not None and resolved_ips:
        try:
            asn_info = asn_fetcher(resolved_ips)
            asn_info.setdefault("availability", "collected")
            provenance["asn_hosting_cdn"] = asn_info.get(
                "source", "authorised_asn_provider"
            )
        except Exception as exc:
            asn_info = {
                "availability": "unavailable",
                "source": None,
                "error": type(exc).__name__,
            }
    else:
        asn_info = {
            "availability": "unavailable",
            "source": None,
            "asn": None,
            "hosting": None,
            "cdn": None,
        }

    if history_fetcher is not None:
        try:
            hist = history_fetcher(host)
            hist.setdefault("availability", "collected")
            provenance["historical_dns_ip"] = hist.get(
                "source", "authorised_history_provider"
            )
        except Exception as exc:
            hist = {
                "availability": "unavailable",
                "source": None,
                "error": type(exc).__name__,
            }
    else:
        hist = {"availability": "unavailable", "source": None, "records": []}

    domain_dns = {
        k: v for k, v in dns_records.items() if k in ("A", "AAAA", "NS", "CNAME")
    }
    offline = analyze_domain(
        Domain(
            host=host,
            source="domain_intel",
            dns=domain_dns,
            asn=asn_info.get("asn"),
            hosting=asn_info.get("hosting"),
        )
    ).model_dump(mode="json")

    statuses = [rdap["availability"], dns["availability"], tls["availability"]]
    overall = (
        "collected"
        if all(s == "collected" for s in statuses)
        else (
            "partial"
            if any(s in ("collected", "partial") for s in statuses)
            else "unavailable"
        )
    )

    result = {
        "host": host,
        "collected_at": ts,
        "availability": overall,
        "cached": False,
        "offline_analysis": offline,
        "rdap": rdap,
        "dns": dns,
        "tls": tls,
        "asn_hosting_cdn": asn_info,
        "historical_dns_ip": hist,
        "provenance": provenance,
    }

    if use_cache and db is not None and not any(
        (rdap_fetcher, dns_resolver, tls_fetcher, asn_fetcher, history_fetcher)
    ):
        cache_set(
            db, "domain_intel", host, result, source="domain_intel", status=overall
        )
    return result
