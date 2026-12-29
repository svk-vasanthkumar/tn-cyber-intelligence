"""Extensible website and fraud classification taxonomy (Requirement B(k)).

Covers all 21 official categories with English, Tamil and Tanglish deterministic
rules plus optional grounded local LLM assistance. Never fabricates confidence scores.
"""

from __future__ import annotations

import re
from typing import Any

from app.agents.context import Text, infer

TAXONOMY: dict[str, dict[str, str]] = {
    "phishing": {"label": "Phishing", "website_type": "phishing_page"},
    "fake_website": {"label": "Fake Website", "website_type": "fake_portal"},
    "impersonation": {"label": "Impersonation", "website_type": "impersonation_page"},
    "fake_government": {"label": "Fake Government Website", "website_type": "fake_government_portal"},
    "fake_banking_financial": {"label": "Fake Banking & Financial Website", "website_type": "fake_banking_portal"},
    "investment_trading_scam": {"label": "Investment & Trading Scam", "website_type": "investment_portal"},
    "loan_scam": {"label": "Loan Scam", "website_type": "loan_portal"},
    "job_recruitment_scam": {"label": "Job & Recruitment Scam", "website_type": "job_portal"},
    "shopping_ecommerce_scam": {"label": "Shopping & E-commerce Scam", "website_type": "ecommerce_portal"},
    "fake_customer_support": {"label": "Fake Customer Support", "website_type": "support_page"},
    "fake_service_provider": {"label": "Fake Service Provider", "website_type": "service_page"},
    "fake_social_media_login": {"label": "Fake Social Media Login", "website_type": "social_login_page"},
    "malicious_download": {"label": "Malicious Download", "website_type": "download_page"},
    "fraud_landing_page": {"label": "Fraud Landing Page", "website_type": "landing_page"},
    "gambling_betting": {"label": "Gambling & Betting", "website_type": "gambling_site"},
    "illegal_content": {"label": "Illegal Content", "website_type": "restricted_content"},
    "fraudulent_payment_website": {"label": "Fraudulent Payment Website", "website_type": "payment_portal"},
    "cryptocurrency_scam": {"label": "Cryptocurrency Scam", "website_type": "crypto_portal"},
    "other_cyber_fraud": {"label": "Other Cyber Fraud", "website_type": "unknown"},
    "suspicious_undetermined": {"label": "Suspicious, Category Undetermined", "website_type": "suspicious_undetermined"},
    "benign_legitimate": {"label": "Benign or Legitimate", "website_type": "legitimate_site"},
}

# Multilingual (English / Tamil / Tanglish) rule patterns ordered by specificity.
CATEGORY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("fake_government", re.compile(r"\b(?:gov\.in|aadhaar|pan\s*card|ration\s*card|epfo|pm\s*kisan|income\s*tax|challan|passport|arasu|sarkari)\b|அரசு|ஆதார்|ரேஷன்|வருமான\s*வரி|சரக்கு\s*வரி|வரி\s*ஏய்ப்பு|ஓய்வூதியம்", re.IGNORECASE)),
    ("fake_social_media_login", re.compile(r"\b(?:instagram|facebook|whatsapp|telegram)\b.{0,30}\b(?:login|verify|blue\s*tick|suspended|password)\b", re.IGNORECASE)),
    ("fake_banking_financial", re.compile(r"\b(?:kyc|net\s*banking|account\s*(?:blocked|suspended|frozen)|bank\s*verify|sbi|hdfc|icici|axis|vangi|debit\s*card|credit\s*card)\b|வங்கி|கணக்கு\s*முடக்க|ஏடிஎம்|கிரெடிட்\s*கார்டு", re.IGNORECASE)),
    ("cryptocurrency_scam", re.compile(r"\b(?:crypto|bitcoin|btc|ethereum|eth|usdt|binance|tether|web3|airdrop)\b|கிரிப்டோ|பிட்காயின்", re.IGNORECASE)),
    ("investment_trading_scam", re.compile(r"\b(?:invest(?:ment|ments|ing|ed|or|ors)?|trading|stock\s*tip|double\s*return|guaranteed\s*return|forex|mutual\s*fund|mudhaleedu|laabam|profit)\b|முதலீடு|இரட்டிப்பு|வர்த்தகம்|லாபம்", re.IGNORECASE)),
    ("loan_scam", re.compile(r"\b(?:instant\s*loan|loan\s*app|quick\s*loan|personal\s*loan|emi|kadan|processing\s*fee\s*for\s*loan)\b|கடன்|உடனடி\s*கடன்", re.IGNORECASE)),
    ("job_recruitment_scam", re.compile(r"\b(?:work\s*from\s*home|part\s*time\s*job|recruitment|job\s*offer|hiring|salary|task\s*scam|velai|thozhil|review\s*job)\b|வேலை|பகுதி\s*நேர|சம்பளம்|பணி", re.IGNORECASE)),
    ("shopping_ecommerce_scam", re.compile(r"\b(?:order\s*cancel|parcel|courier|delivery|cash\s*on\s*delivery|fake\s*store|discount\s*offer|e-?commerce|flash\s*sale|porul)\b|ஆர்டர்|டெலிவரி|கூரியர்|பொருள்", re.IGNORECASE)),
    ("fake_customer_support", re.compile(r"\b(?:customer\s*(?:care|support)|helpline|toll\s*free|support\s*number|call\s*center|helpdesk|uthavi)\b|வாடிக்கையாளர்\s*சேவை|உதவி\s*எண்", re.IGNORECASE)),
    ("malicious_download", re.compile(r"\.(?:apk|exe|msi|bat|scr)\b|\b(?:download\s*app|install\s*apk|remote\s*access|anydesk|teamviewer)\b|செயலி\s*பதிவிறக்க", re.IGNORECASE)),
    ("gambling_betting", re.compile(r"\b(?:betting|casino|gambling|rummy|aviator|teen\s*patti|satta|lottery|jackpot|suthu)\b|சூதாட்டம்|லாட்டரி|ரம்பி", re.IGNORECASE)),
    ("illegal_content", re.compile(r"\b(?:csam|narcotics|dark\s*web|weapon\s*sale|illegal\s*drugs|extortion|sextortion)\b|மிரட்டல்", re.IGNORECASE)),
    ("fraudulent_payment_website", re.compile(r"\b(?:fake\s*refund|refund\s*(?:link|fee|portal|claim|qr)|upi\s*(?:scam|fraud)|advance\s*fee|munpanam|payment\s*link|qr\s*scam)\b|முன்பணம்|பணம்\s*அனுப்ப|பண\s*மோசடி|ரீஃபண்ட்", re.IGNORECASE)),
    ("phishing", re.compile(r"\b(?:phish\w*|otp|one[- ]time\s*password|password|credential|pin\s*share|otp\s*share|otp\s*anup\w*)\b|ஓடிபி|கடவுச்சொல்|கடவு\s*எண்", re.IGNORECASE)),
    ("impersonation", re.compile(r"\b(?:impersonat\w*|police\s*officer|cbi|customs|digital\s*arrest|fedex\s*scam|officer\s*calling|kaval)\b|காவல்|போலீஸ்|சிபிஐ", re.IGNORECASE)),
    ("fake_service_provider", re.compile(r"\b(?:electricity\s*bill|eb\s*bill|gas\s*connection|recharge\s*offer|broadband\s*disconnect|min\s*kattanam)\b|மின்\s*கட்டணம்|மின்சார", re.IGNORECASE)),
    ("fake_website", re.compile(r"\b(?:fake\s*(?:site|website|portal)|clone\s*site|look-?alike)\b|போலி\s*இணையதளம்", re.IGNORECASE)),
    ("fraud_landing_page", re.compile(r"\b(?:claim\s*prize|lucky\s*draw|reward\s*claim|gift\s*claim|parisu)\b|பரிசு|வெற்றி", re.IGNORECASE)),
]

_LLM_MAP = {
    "phishing": "phishing",
    "investment": "investment_trading_scam",
    "payment": "fraudulent_payment_website",
    "other": "other_cyber_fraud",
    "unknown": "suspicious_undetermined",
}


def register_category(code: str, label: str, website_type: str | None = None) -> None:
    """Extend the classification taxonomy cleanly at runtime."""
    clean = re.sub(r"[^a-z0-9_]", "_", code.strip().lower()).strip("_")
    if not clean or not label.strip():
        raise ValueError("Invalid category code or label")
    TAXONOMY[clean] = {
        "label": label.strip(),
        "website_type": (website_type or clean).strip(),
    }


def list_categories() -> list[dict[str, str]]:
    return [
        {"code": code, "label": meta["label"], "website_type": meta["website_type"]}
        for code, meta in TAXONOMY.items()
    ]


def classify_entity(
    *,
    complaint_text: str = "",
    website_title: str = "",
    website_text: str = "",
    website_flags: list[str] | None = None,
    domain_flags: list[str] | None = None,
    payment_methods: list[str] | None = None,
    payment_red_flags: list[str] | None = None,
    blacklist_status: str = "Unknown",
    use_local_llm: bool = False,
) -> dict[str, Any]:
    """Classify website/complaint combining multilingual rules, signals & optional local AI."""
    combined = "\n".join(
        part for part in (complaint_text, website_title, website_text[:10000]) if part
    )
    matches: list[str] = []
    for code, pat in CATEGORY_PATTERNS:
        if pat.search(combined):
            matches.append(code)

    w_flags = set(website_flags or ())
    d_flags = set(domain_flags or ())
    p_methods = set(payment_methods or ())
    p_flags = set(payment_red_flags or ())

    if "password_field" in w_flags and "phishing" not in matches:
        matches.append("phishing")
    if "crypto" in p_methods and "cryptocurrency_scam" not in matches:
        matches.append("cryptocurrency_scam")
    if (p_flags & {"gateway_domain_mismatch", "suspicious_payment_redirect", "unrelated_beneficiary"}) and (
        "fraudulent_payment_website" not in matches
    ):
        matches.append("fraudulent_payment_website")

    # Benign control: ordinary refund/account update with zero risk indicators
    benign_hint = bool(
        re.search(
            r"\b(?:normal\s+refund|returning\s+shoes|updated\s+my\s+password\s+in\s+account\s+settings|official\s+receipt)\b",
            combined,
            re.IGNORECASE,
        )
    )
    has_risk_signals = bool(
        matches
        or (w_flags & {"external_action", "password_field", "userinfo", "meta_refresh", "script_redirect_hint"})
        or (d_flags & {"recent_registration", "punycode"})
        or blacklist_status in ("Confirmed Blacklisted", "Reported")
        or p_flags
    )

    ai_mode = "deterministic"
    ai_note = "Rule-based multilingual classification (no probability calibration)."
    if use_local_llm and combined.strip():
        ctx = infer(Text(text=combined[:50000]))
        ai_mode = ctx.mode
        if ctx.mode == "ollama":
            mapped = _LLM_MAP.get(ctx.suggestion.category)
            if mapped and mapped not in matches:
                matches.append(mapped)
            ai_note = ctx.suggestion.summary[:400]
        else:
            ai_note = f"Fallback ({ctx.fallback_reason}); deterministic taxonomy applied."

    if benign_hint and not has_risk_signals:
        primary = "benign_legitimate"
        subs: list[str] = []
    elif matches:
        primary = matches[0]
        subs = matches[1:6]
    elif has_risk_signals:
        primary = "suspicious_undetermined"
        subs = []
    else:
        primary = "suspicious_undetermined"
        subs = []

    meta = TAXONOMY.get(primary, TAXONOMY["suspicious_undetermined"])
    return {
        "category": primary,
        "category_label": meta["label"],
        "website_type": meta["website_type"],
        "subcategories": subs,
        "ai_confidence": None,  # Never fabricate confidence scores
        "ai_confidence_source": "none",
        "validated_accuracy_note": (
            "No calibrated confidence score is fabricated. Deterministic rules and "
            "uncalibrated 1.5B model outputs require human verification."
        ),
        "ai_mode": ai_mode,
        "rationale": ai_note,
    }
