"""Separate configurable weighted payment risk engine (Requirement B(h)).

Covers all 16 payment red flags with versioned weights and thresholds.
Unknown information is never treated as confirmed suspicious activity.
"""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.processing import ScoringConfig

DEFAULT_PAYMENT_WEIGHTS: dict[str, int] = {
    "anonymous_transfer": 12,
    "personal_account_collection": 10,
    "unrelated_beneficiary": 12,
    "multiple_payment_identifiers": 8,
    "gateway_domain_mismatch": 12,
    "suspicious_payment_link": 10,
    "crypto_only_payment": 12,
    "gift_card_or_voucher": 10,
    "unidentified_qr_beneficiary": 9,
    "advance_fee_request": 12,
    "repeated_payment_identifier": 7,
    "shared_payment_infrastructure": 15,
    "invalid_payment_uri": 7,
    "international_wire_request": 9,
    "urgency_payment_pressure": 7,
    "unverified_gateway_claim": 6,
}

DEFAULT_PAYMENT_THRESHOLDS: list[int] = [25, 50, 75]

_PERSONAL_HANDLE_HINT = re.compile(
    r"(?:gmail|personal|savings|myname|self|rahul|kumar|ravi|priya|arun|suresh|account\d+)",
    re.IGNORECASE,
)
_URGENCY_PAY = re.compile(
    r"\b(?:urgent|immediately|right now|within \d+\s*(?:min|hour)|last chance)\b|உடனே|\budane\b",
    re.IGNORECASE,
)
_KNOWN_GATEWAY_NAMES = (
    "razorpay",
    "paytm",
    "phonepe",
    "cashfree",
    "ccavenue",
    "billdesk",
    "payu",
    "stripe",
    "paypal",
    "instamojo",
)


def _config_version(weights: dict[str, int], thresholds: list[int]) -> str:
    raw = json.dumps({"w": weights, "t": thresholds}, sort_keys=True).encode("utf-8")
    return "pay-v1-" + hashlib.sha256(raw).hexdigest()[:12]


def get_active_payment_config(db: Session | None = None) -> tuple[dict[str, int], list[int], str]:
    if db is not None:
        cfg = db.scalar(
            select(ScoringConfig)
            .where(ScoringConfig.scope == "payment", ScoringConfig.active.is_(True))
            .order_by(ScoringConfig.id.desc())
        )
        if cfg:
            return dict(cfg.weights), list(cfg.thresholds), cfg.version_tag
    return (
        dict(DEFAULT_PAYMENT_WEIGHTS),
        list(DEFAULT_PAYMENT_THRESHOLDS),
        _config_version(DEFAULT_PAYMENT_WEIGHTS, DEFAULT_PAYMENT_THRESHOLDS),
    )


def score_payment_risk(
    payment_result: dict[str, Any],
    *,
    text: str = "",
    shared_payment_ids: list[str] | None = None,
    weights: dict[str, int] | None = None,
    thresholds: list[int] | None = None,
    config_version: str | None = None,
) -> dict[str, Any]:
    """Compute explainable 0-100 weighted payment risk percentage across all 16 red flags."""
    w = dict(weights or DEFAULT_PAYMENT_WEIGHTS)
    t = list(thresholds or DEFAULT_PAYMENT_THRESHOLDS)
    ver = config_version or _config_version(w, t)

    methods = set(payment_result.get("payment_methods") or [])
    flags_in = set(payment_result.get("flags") or [])
    identifiers: dict[str, str] = dict(payment_result.get("identifiers") or {})
    wallets: dict[str, str] = dict(payment_result.get("wallet_checks") or {})
    gateways: list[str] = list(payment_result.get("gateway_domains") or [])
    beneficiaries: list[str] = list(payment_result.get("beneficiaries") or [])
    pay_links: list[str] = list(payment_result.get("payment_links") or [])
    shared = list(shared_payment_ids or payment_result.get("shared") or [])
    lower_text = text.lower()

    triggered: list[dict[str, Any]] = []

    def add_flag(key: str, reason: str, evidence: Any) -> None:
        if key not in w:
            return
        triggered.append(
            {
                "flag": key,
                "weight": w[key],
                "reason": reason,
                "evidence": evidence,
            }
        )

    fiat_methods = methods & {
        "upi",
        "bank_transfer",
        "imps",
        "neft",
        "rtgs",
        "card",
        "net_banking",
        "payment_gateway",
    }

    if "anonymous_transfer_indicator" in flags_in or bool(methods & {"gift_card", "voucher"}):
        add_flag(
            "anonymous_transfer",
            "Anonymous or irreversible transfer method observed",
            sorted(methods & {"gift_card", "voucher", "crypto"}),
        )
    if any(_PERSONAL_HANDLE_HINT.search(v) for v in identifiers) or (
        identifiers and not gateways and "bank_transfer" not in methods
    ):
        add_flag(
            "personal_account_collection",
            "Payment identifiers appear personal or lack merchant gateway evidence",
            sorted(identifiers.keys())[:10],
        )
    if "unrelated_beneficiary" in flags_in:
        add_flag(
            "unrelated_beneficiary",
            "Displayed beneficiary does not match the website domain",
            beneficiaries[:10],
        )
    if "multiple_payment_identifiers" in flags_in or (len(identifiers) + len(wallets) >= 2):
        add_flag(
            "multiple_payment_identifiers",
            "Multiple distinct payment identifiers detected",
            {"identifiers": sorted(identifiers)[:10], "wallets": sorted(wallets)[:5]},
        )
    if "gateway_domain_mismatch" in flags_in:
        add_flag(
            "gateway_domain_mismatch",
            "Payment gateway domain does not match website domain",
            gateways[:10],
        )
    if "suspicious_payment_redirect" in flags_in or (
        pay_links and any("upi://" in l.lower() or "rzp.io" in l.lower() for l in pay_links)
    ):
        add_flag(
            "suspicious_payment_link",
            "Direct or redirected payment link observed",
            pay_links[:10],
        )
    if (wallets or "crypto" in methods) and not fiat_methods:
        add_flag(
            "crypto_only_payment",
            "Cryptocurrency requested without regulated fiat rails",
            sorted(wallets.keys())[:5] or ["crypto"],
        )
    if methods & {"gift_card", "voucher"}:
        add_flag(
            "gift_card_or_voucher",
            "Gift card or voucher payment requested",
            sorted(methods & {"gift_card", "voucher"}),
        )
    if "upi_qr" in methods and not beneficiaries:
        add_flag(
            "unidentified_qr_beneficiary",
            "QR payment present without identifiable payee name",
            {"payment_methods": sorted(methods), "beneficiaries": beneficiaries},
        )
    if "advance_fee" in flags_in:
        add_flag(
            "advance_fee_request",
            "Advance fee or upfront deposit indicator observed",
            payment_result.get("keywords", []),
        )
    if "repeated_mention" in flags_in:
        add_flag(
            "repeated_payment_identifier",
            "Same payment identifier repeated multiple times",
            payment_result.get("occurrences", {}),
        )
    if shared or "shared_payment" in flags_in:
        add_flag(
            "shared_payment_infrastructure",
            "Payment identifier shared across multiple complaints",
            shared[:10],
        )
    if "invalid_payment_uri" in flags_in:
        add_flag(
            "invalid_payment_uri",
            "Malformed payment URI detected",
            payment_result.get("uri_count", 0),
        )
    if "international_payment" in methods:
        add_flag(
            "international_wire_request",
            "International wire or remittance method mentioned",
            ["international_payment"],
        )
    if _URGENCY_PAY.search(lower_text):
        add_flag(
            "urgency_payment_pressure",
            "Urgent or immediate payment pressure wording present",
            "urgency_keyword_match",
        )
    claimed_gw = [g for g in _KNOWN_GATEWAY_NAMES if g in lower_text]
    if claimed_gw and not gateways:
        add_flag(
            "unverified_gateway_claim",
            "Payment gateway name mentioned without matching gateway domain",
            claimed_gw,
        )

    total_possible = max(1, sum(w.values()))
    raw_sum = sum(f["weight"] for f in triggered)
    pct = round(min(100.0, (raw_sum / total_possible) * 100.0), 2)
    level = ("Low", "Medium", "High", "Critical")[sum(pct >= thr for thr in t)]

    if beneficiaries:
        ben_vis = "visible"
    elif "upi_qr" in methods or identifiers:
        ben_vis = "unidentified"
    else:
        ben_vis = "none"

    anon = any(
        f["flag"] in ("anonymous_transfer", "gift_card_or_voucher", "crypto_only_payment")
        for f in triggered
    )
    suspicious = bool(triggered)
    gw_status = (
        "Requires Verification"
        if (gateways or "unverified_gateway_claim" in {f["flag"] for f in triggered})
        else ("Unknown" if not methods else "Not Observed")
    )

    return {
        "payment_modes": sorted(methods),
        "gateway_identification": {
            "domains": gateways,
            "claimed_in_text": claimed_gw,
            "verified": None,
        },
        "gateway_domains": gateways,
        "beneficiary_visibility": ben_vis,
        "beneficiaries": beneficiaries,
        "anonymous_payment": anon,
        "suspicious_payment": suspicious,
        "illegal_or_unauthorised_gateway": gw_status,
        "red_flags": triggered,
        "red_flag_count": len(triggered),
        "applicable_criteria": len(DEFAULT_PAYMENT_WEIGHTS),
        "payment_risk_pct": pct,
        "payment_risk_level": level,
        "reasons": [f["reason"] for f in triggered],
        "scoring_config_version": ver,
        "human_verification_status": "pending",
        "unknown": ["account ownership", "gateway authorization", "merchant legitimacy"],
        "interpretation": (
            "Weighted payment risk is a triage indicator only, not proof of illegal payment activity. "
            "Unknown information is not treated as confirmed suspicious activity."
        ),
    }
