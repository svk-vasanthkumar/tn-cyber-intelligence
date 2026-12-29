import os
from datetime import UTC, datetime
from ipaddress import ip_address, ip_network

from fastapi import APIRouter, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.agents.website import Observation, address

router = APIRouter(prefix="/analysis", tags=["Offline analysis"])


class Event(BaseModel):
    eventAction: str
    eventDate: AwareDatetime | None = None


class NS(BaseModel):
    ldhName: str


class RDAP(BaseModel):
    ldhName: str | None = None
    events: list[Event] = Field(default_factory=list, max_length=100)
    nameservers: list[NS] = Field(default_factory=list, max_length=100)


class Domain(BaseModel):
    model_config = ConfigDict(extra="forbid")
    host: str = Field(min_length=1, max_length=253)
    source: str = Field(default="submitted fixture", max_length=200)
    rdap: RDAP = RDAP()
    verified_date: bool = False
    dns: dict[str, list[str]] = {}
    asn: int | None = Field(None, ge=1, le=4294967295)
    hosting: str | None = Field(None, max_length=150)


class DomainResult(Observation):
    host: str
    parent_estimate: str | None
    subdomain: str | None
    age_days: int | None
    nameservers: list[str]
    addresses: dict[str, str]
    asn: int | None
    hosting: str | None
    aliases: list[str]


DOC_NETWORKS = (
    ip_network("192.0.2.0/24"),
    ip_network("198.51.100.0/24"),
    ip_network("203.0.113.0/24"),
    ip_network("2001:db8::/32"),
)


def classify(value: str) -> str:
    ip = ip_address(value)
    if any(ip in net for net in DOC_NETWORKS):
        return "documentation"
    for prop in (
        "unspecified",
        "loopback",
        "link_local",
        "multicast",
        "reserved",
        "global",
        "private",
    ):
        if getattr(ip, "is_" + prop):
            return prop
    return "other"


@router.post("/domain")
def analyze_domain(data: Domain) -> DomainResult:
    flags = []
    parent = sub = None
    ips = {}
    try:
        host = address(data.host)
        try:
            ips[host] = classify(host)
        except ValueError:
            labels = host.split(".")
            if len(labels) < 2 or labels[-1].isdigit():
                raise ValueError
            n = (
                3
                if ".".join(labels[-2:])
                in {"co.in", "gov.in", "org.in", "co.uk", "net.in", "ac.in"}
                else 2
            )
            if len(labels) < n:
                raise ValueError
            parent = ".".join(labels[-n:])
            sub = ".".join(labels[:-n])
            if "xn--" in host:
                flags.append("punycode")
            if len(labels) - n >= 3:
                flags.append("deep_host")
        if data.rdap.ldhName and address(data.rdap.ldhName) not in (parent, host):
            raise ValueError
        records: dict[str, list[str]] = {}
        for k, v in data.dns.items():
            records.setdefault(k.upper(), []).extend(v)
        if (
            records.keys() - {"A", "AAAA", "NS", "CNAME"}
            or sum(map(len, records.values())) > 200
        ):
            raise ValueError
        for kind, version in (("A", 4), ("AAAA", 6)):
            for item in records.get(kind, []):
                ip = ip_address(item)
                if ip.version != version:
                    raise ValueError
                ips[str(ip)] = classify(item)
        ns = sorted(
            {
                address(n)
                for n in records.get("NS", [])
                + [x.ldhName for x in data.rdap.nameservers]
            }
        )
        aliases = [address(n) for n in records.get("CNAME", [])]
    except ValueError:
        raise HTTPException(422, "Invalid host or inconsistent records") from None
    dates = {
        e.eventDate
        for e in data.rdap.events
        if e.eventAction == "registration" and e.eventDate
    }
    age = None
    if data.verified_date and len(dates) == 1:
        days = (datetime.now(UTC) - dates.pop()).days
        if days >= 0:
            age = days
            if days < int(os.getenv("TN_NEW_DOMAIN_DAYS", "30")):
                flags.append("recent_registration")
    unknown = [
        key
        for key, v in {
            "registration": age,
            "nameservers": ns or None,
            "addresses": ips or None,
            "asn": data.asn,
            "hosting": data.hosting,
        }.items()
        if v is None
    ]
    return DomainResult(
        source=data.source,
        host=host,
        parent_estimate=parent,
        subdomain=sub,
        age_days=age,
        nameservers=ns,
        addresses=ips,
        aliases=aliases,
        asn=data.asn,
        hosting=data.hosting,
        flags=flags,
        unknown=unknown,
    )


@router.post("/infrastructure")
def relationships(items: list[Domain]) -> dict[str, list[str]]:
    if len(items) > 100:
        raise HTTPException(422, "Maximum 100 domains per infrastructure request")
    groups = {}
    for item in items:
        r = analyze_domain(item)
        for key in (
            list(r.addresses)
            + r.nameservers
            + r.aliases
            + ([f"AS{r.asn}"] if r.asn else [])
        ):
            groups.setdefault(key, set()).add(r.host)
    return {k: sorted(v) for k, v in groups.items() if len(v) > 1}
