"""Comprehensive synthetic tests for Step 2 intelligence requirements B(a)-B(g), B(m), B(n)."""

from __future__ import annotations

import base64
import io
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
import numpy as np
import zxingcpp
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.agents.correlation_agent import CorrelationAgent
from app.agents.extraction_agent import ExtractionAgent
from app.agents.payment import Payment, analyze_payment
from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from app.models import Case, Complaint
from app.models.intelligence import CollectionJob
from app.services.blacklist_service import (
    cache_get,
    cache_set,
    import_blacklist_entries,
    lookup_blacklist,
)
from app.services.collector import (
    DNSLookupError,
    SSRFBlockedError,
    collect_website,
    recover_interrupted_jobs,
    validate_public_url,
)
from app.services.correlation_service import (
    correlate_infrastructure,
    list_infrastructure_relations,
)
from app.services.domain_intel import collect_domain_intelligence
from app.services.evidence import intact, manifest, preserve_collected_evidence
from app.services.upload_service import process_complaint_upload
from main import app
from migrate import migrate

FIXTURE_NCRP = Path(__file__).parent / "fixtures" / "ncrp_sample.csv"


def make_qr_png(text: str) -> tuple[bytes, str]:
    code = zxingcpp.create_barcode(text, zxingcpp.BarcodeFormat.QRCode)
    img = zxingcpp.write_barcode_to_image(code, scale=4)
    buf = io.BytesIO()
    Image.fromarray(np.asarray(img)).save(buf, format="PNG")
    raw = buf.getvalue()
    return raw, base64.b64encode(raw).decode()


class Step2Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db_path = Path(tmp.name) / "step2.db"
        migrate(self.db_path)
        self.engine = create_engine(
            "sqlite:///" + self.db_path.as_posix(),
            connect_args={"check_same_thread": False, "timeout": 5.0},
        )
        event.listen(self.engine, "connect", enable_foreign_keys)
        self.addCleanup(self.engine.dispose)
        self.Session = sessionmaker(self.engine, autoflush=False)

        def _db():
            with self.Session() as s:
                yield s

        app.dependency_overrides[get_db] = _db
        self.addCleanup(app.dependency_overrides.clear)
        for target, val in [
            ("main.engine", self.engine),
            ("app.api.health.engine", self.engine),
            ("app.services.workflow.SessionLocal", self.Session),
            ("main.EVIDENCE_DIR", self.db_path.parent),
            ("main.UPLOAD_DIR", self.db_path.parent),
        ]:
            self.enterContext(patch(target, val))
        self.enterContext(
            patch.dict(
                "os.environ",
                {
                    "TN_OLLAMA_ENABLED": "0",
                    "TN_EXTERNAL_COLLECTION_ENABLED": "0",
                    "TN_BROWSER_ENABLED": "0",
                    "TN_BLACKLIST_FEEDS_ENABLED": "0",
                },
            )
        )
        attempts.clear()
        self.client = self.enterContext(
            TestClient(app, base_url="http://testserver/api/v1/")
        )
        self.password = secrets.token_urlsafe(20)
        with self.Session() as db:
            enroll(
                db,
                NewOfficer(
                    username="admin", password=self.password, role="administrator"
                ),
                "step2",
            )
        r = self.client.post(
            "auth/login", json={"username": "admin", "password": self.password}
        )
        self.assertEqual(r.status_code, 200)
        self.client.headers["Authorization"] = "Bearer " + r.json()["access_token"]

    # --- B(a) NCRP ingestion ---
    def test_ba_ncrp_upload_and_metadata_preservation(self):
        raw = FIXTURE_NCRP.read_bytes()
        with self.Session() as db:
            res = process_complaint_upload(db, "ncrp_sample.csv", raw)
            self.assertEqual((res.imported, res.duplicates, res.invalid), (2, 1, 1))
            c1 = db.get(Complaint, 1)
            self.assertEqual(c1.complaint_ref, "NCRP-SYN-0001")
            self.assertIn("Suspect Details:", c1.description)
            self.assertIn("scam-syn@ybl", c1.description)
            self.assertEqual(c1.source_metadata["District"], "Chennai")
            self.assertEqual(c1.source_metadata["Suspect Mobile"], "9876543210")
            self.assertEqual(c1.category, "Online Financial Fraud / UPI Fraud")

    # --- B(b) Expanded cyber indicator extraction ---
    def test_bb_expanded_extraction_and_provenance(self):
        agent = ExtractionAgent()
        text = (
            "Follow Instagram: @fraud_insta and https://instagram.com/fake_shop "
            "or https://facebook.com/scampage.demo. Join Telegram @fake_channel_01 "
            "and https://t.me/+InviteCode123. WhatsApp: https://wa.me/919876543210 "
            "pay via upi://pay?pa=demo%40ybl&pn=EvilCorp or https://rzp.io/l/fake123 "
            "wallet 0x1234567890abcdef1234567890abcdef12345678 mail help@fraud.example"
        )
        items = agent.extract_with_provenance(text, source_field="ncrp_info")
        types = {i["indicator_type"] for i in items}
        for needed in (
            "instagram_handle",
            "facebook_profile",
            "telegram_handle",
            "whatsapp_link",
            "payment_link",
            "upi",
            "phone",
            "email",
            "ethereum_candidate",
        ):
            self.assertIn(needed, types, f"Missing {needed} in {types}")
        self.assertTrue(all(i["source_field"] == "ncrp_info" for i in items))

    # --- B(c) Look-alike detection ---
    def test_bc_lookalike_detection(self):
        agent = CorrelationAgent()
        leads = agent.find_lookalikes(
            candidates=["sbi-login.xyz", "sbl-login.com", "sbі-login.com"],
            references=["sbi-login.com"],
        )
        types = {lead["match_type"] for lead in leads}
        self.assertIn("tld_variation", types)
        self.assertIn("homoglyph_or_separator_variation", types)
        self.assertTrue(all(lead["is_proof_of_fraud"] is False for lead in leads))

    # --- B(d) Controlled website collector & SSRF ---
    def test_bd_ssrf_and_redirect_blocking(self):
        for bad in (
            "file:///etc/passwd",
            "http://user:pass@public.example/",
            "http://127.0.0.1/",
            "http://169.254.169.254/latest/meta-data/",
            "http://10.0.0.5/",
            "http://192.168.1.1/",
            "http://100.64.0.1/",
        ):
            with self.assertRaises(SSRFBlockedError, msg=bad):
                validate_public_url(bad)

        def bad_resolver(_host: str):
            raise DNSLookupError("NXDOMAIN")

        with self.assertRaises(DNSLookupError):
            validate_public_url("https://expired.example", resolver=bad_resolver)

        # Disabled by default
        disabled = collect_website("https://public.example")
        self.assertEqual(disabled["status"], "disabled")

        # Redirect to loopback must be blocked
        def redirect_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(302, headers={"Location": "http://127.0.0.1/admin"})

        res_redir = collect_website(
            "https://public.example/start",
            transport=httpx.MockTransport(redirect_handler),
            resolver=lambda h: ["203.0.113.10"] if "public.example" in h else ["127.0.0.1"],
            allow_test_nets=True,
            bypass_enabled_flag=True,
        )
        self.assertEqual(res_redir["status"], "ssrf_blocked")

        # CAPTCHA detection
        def captcha_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                403,
                headers={"Content-Type": "text/html"},
                text="<html><title>Check</title><body>Verify you are human (reCAPTCHA)</body></html>",
            )

        res_cap = collect_website(
            "https://public.example/captcha",
            transport=httpx.MockTransport(captcha_handler),
            resolver=lambda h: ["203.0.113.10"],
            allow_test_nets=True,
            bypass_enabled_flag=True,
        )
        self.assertEqual(res_cap["status"], "captcha_detected")

        # Download blocking
        def download_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                headers={"Content-Disposition": 'attachment; filename="malware.exe"'},
                content=b"MZ",
            )

        res_dl = collect_website(
            "https://public.example/file",
            transport=httpx.MockTransport(download_handler),
            resolver=lambda h: ["203.0.113.10"],
            allow_test_nets=True,
            bypass_enabled_flag=True,
        )
        self.assertEqual(res_dl["status"], "download_blocked")

    # --- B(d) + B(n) Collection with QR & automated evidence preservation ---
    def test_bd_bn_collect_and_preserve_evidence(self):
        _, qr_b64 = make_qr_png("upi://pay?pa=fraudqr@ybl&pn=UnknownShop")
        html = (
            f"<html><title>Pay Portal</title><body>"
            f"<p>Contact ops@pay.example or 9876543210</p>"
            f"<form action='https://rzp.io/l/demo'><input name='upi'></form>"
            f"<img alt='UPI QR' src='data:image/png;base64,{qr_b64}'>"
            f"</body></html>"
        )

        def ok_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200, headers={"Content-Type": "text/html"}, text=html
            )

        snap = collect_website(
            "https://pay-syn.example/checkout",
            transport=httpx.MockTransport(ok_handler),
            resolver=lambda h: ["203.0.113.20"],
            allow_test_nets=True,
            bypass_enabled_flag=True,
        )
        self.assertEqual(snap["status"], "collected")
        self.assertEqual(snap["title"], "Pay Portal")
        self.assertEqual(len(snap["qr_decoded"]), 1)
        self.assertIn("fraudqr@ybl", snap["qr_decoded"][0]["text"])

        with self.Session() as db:
            db.add(Complaint(complaint_ref="EV-SYN", description="Evidence preservation test"))
            db.flush()
            case = Case(complaint_id=1, status="completed")
            db.add(case)
            db.flush()
            pay = analyze_payment(
                Payment(text=snap["visible_text"], site_url=snap["final_url"], html=snap["html"])
            ).model_dump(mode="json")
            ids = preserve_collected_evidence(
                db, case.id, snap, payment_summary=pay, source_refs=["synthetic_fixture"]
            )
            db.commit()
            self.assertEqual(len(ids), 3)  # json bundle + html + qr png
            files = manifest(db, case.id)
            self.assertTrue(all(intact(f) for f in files))

    # --- B(e) Domain intelligence with provenance & zero fabrication ---
    def test_be_domain_intel_provenance_and_disabled(self):
        dis = collect_domain_intelligence("example.test")
        self.assertEqual(dis["availability"], "disabled")
        self.assertIsNone(dis["rdap"]["source"])

        res = collect_domain_intelligence(
            "syn-domain.example",
            bypass_enabled_flag=True,
            rdap_fetcher=lambda h: {
                "source": "mock_rdap",
                "payload": {
                    "ldhName": h,
                    "status": ["clientTransferProhibited"],
                    "events": [
                        {"eventAction": "registration", "eventDate": "2026-12-01T00:00:00Z"},
                        {"eventAction": "expiration", "eventDate": "2027-12-01T00:00:00Z"},
                    ],
                    "nameservers": [{"ldhName": "ns1.syn.example"}],
                    "entities": [
                        {
                            "roles": ["registrar"],
                            "vcardArray": ["vcard", [["fn", {}, "text", "Example Registrar"]]],
                        },
                        {
                            "roles": ["abuse"],
                            "vcardArray": ["vcard", [["email", {}, "text", "abuse@syn.example"]]],
                        },
                    ],
                },
            },
            dns_resolver=lambda h: {
                "source": "mock_dns",
                "records": {
                    "A": ["192.0.2.55"],
                    "NS": ["ns1.syn.example"],
                    "MX": ["mail.syn.example"],
                },
            },
            tls_fetcher=lambda h, ip: {
                "availability": "collected",
                "source": "mock_tls",
                "issuer": "Test CA",
                "sha256_fingerprint": "abcd1234",
            },
            asn_fetcher=lambda ips: {
                "source": "mock_asn",
                "asn": 64500,
                "hosting": "Test Host",
                "cdn": None,
            },
            history_fetcher=lambda h: {
                "source": "mock_history",
                "records": [{"ip": "198.51.100.7", "seen": "2026-11-01"}],
            },
        )
        self.assertEqual(res["availability"], "collected")
        self.assertEqual(res["rdap"]["registrar"], "Example Registrar")
        self.assertEqual(res["rdap"]["abuse_contacts"], ["abuse@syn.example"])
        self.assertEqual(res["dns"]["mx"], ["mail.syn.example"])
        self.assertEqual(res["tls"]["sha256_fingerprint"], "abcd1234")
        self.assertEqual(res["asn_hosting_cdn"]["asn"], 64500)
        self.assertEqual(len(res["historical_dns_ip"]["records"]), 1)

    # --- B(f) Blacklist status distinction & TTL cache ---
    def test_bf_blacklist_distinctions_and_cache(self):
        with self.Session() as db:
            # Unavailable external source => Unknown (NOT Not Found)
            unk = lookup_blacklist(db, "domain", "clean.example")
            self.assertEqual(unk["status"], "Unknown")
            # Available external source with no match => Not Found
            nf = lookup_blacklist(
                db, "domain", "clean.example", external_source_available=True
            )
            self.assertEqual(nf["status"], "Not Found")

            res = import_blacklist_entries(
                db,
                [
                    {
                        "indicator_type": "domain",
                        "value": "bad.example",
                        "source": "cert_in_mock",
                        "reliability": "high",
                        "status": "Confirmed Blacklisted",
                        "category": "phishing",
                        "reason": "Synthetic test feed",
                        "previous_complaints": 4,
                        "previous_actions": ["takedown_requested"],
                    }
                ],
                actor="admin",
            )
            self.assertEqual((res["imported"], res["invalid"]), (1, 0))
            hit = lookup_blacklist(db, "domain", "bad.example")
            self.assertEqual(hit["status"], "Confirmed Blacklisted")
            self.assertEqual(hit["matches"][0]["previous_complaints"], 4)

            cache_set(db, "domain_intel", "cached.example", {"ok": True}, source="test", ttl_seconds=60)
            got = cache_get(db, "domain_intel", "cached.example")
            self.assertIsNotNone(got)
            self.assertTrue(got["cached"])

    # --- B(g) Extended payment intelligence ---
    def test_bg_payment_methods_and_red_flags(self):
        _, qr_b64 = make_qr_png("upi://pay?pa=other@ybl&pn=RandomGuy")
        p = analyze_payment(
            Payment(
                text="Pay via NEFT, IMPS, gift card or bitcoin 1111111111111111111114oLvT2",
                site_url="https://fake-shop.example/pay",
                html='<a href="https://rzp.io/l/pay">Pay</a><script>location.href="https://rzp.io/l/pay"</script>',
                qr_images=[qr_b64],
            )
        )
        for method in ("neft", "imps", "gift_card", "crypto", "upi_qr", "payment_link"):
            self.assertIn(method, p.payment_methods)
        for flag in (
            "anonymous_transfer_indicator",
            "gateway_domain_mismatch",
            "suspicious_payment_redirect",
            "unrelated_beneficiary",
        ):
            self.assertIn(flag, p.flags)
        self.assertIn("observed_evidence", p.model_dump())
        self.assertIn("suspected_findings", p.model_dump())

    # --- B(m) Infrastructure correlation ---
    def test_bm_infrastructure_correlation_persistence(self):
        with self.Session() as db:
            edges = correlate_infrastructure(
                db,
                [
                    {
                        "host": "a.example",
                        "ips": ["192.0.2.1"],
                        "nameservers": ["ns1.example"],
                        "cert_sha256": "deadbeef",
                        "historical_ips": ["198.51.100.2"],
                        "registrar": "RegX",
                        "redirects_to": ["b.example"],
                        "payment_identifiers": ["same@ybl"],
                    },
                    {
                        "host": "b.example",
                        "ips": ["192.0.2.1"],
                        "nameservers": ["ns1.example"],
                        "cert_sha256": "deadbeef",
                        "historical_ips": ["198.51.100.2"],
                        "registrar": "RegX",
                        "payment_identifiers": ["same@ybl"],
                    },
                ],
            )
            rel_types = {e["relation_type"] for e in edges}
            self.assertTrue(
                {
                    "shared_ip",
                    "shared_ns",
                    "shared_cert",
                    "historical_domain_ip",
                    "registration_link",
                    "redirect_domain",
                    "shared_payment",
                }
                <= rel_types
            )
            listed = list_infrastructure_relations(db)
            self.assertEqual(listed["total"], 7)

    # --- Recovery of interrupted collection jobs ---
    def test_recover_interrupted_collection_jobs(self):
        with self.Session() as db:
            j = CollectionJob(kind="website", target="https://a.example", status="running")
            db.add(j)
            db.commit()
            self.assertEqual(recover_interrupted_jobs(db), 1)
            db.refresh(j)
            self.assertEqual(j.status, "failed")

    # --- All 13 new Step 2 API operations end-to-end ---
    def test_all_13_new_api_operations(self):
        c = self.client
        # 1. POST /intelligence/blacklist/import
        r = c.post(
            "intelligence/blacklist/import",
            json={
                "entries": [
                    {
                        "indicator_type": "domain",
                        "value": "bl-api.example",
                        "source": "mock_feed",
                        "reliability": "high",
                        "status": "Confirmed Blacklisted",
                    }
                ]
            },
        )
        self.assertEqual(r.status_code, 200)
        # 2. GET /intelligence/blacklist
        self.assertEqual(c.get("intelligence/blacklist").json()["total"], 1)
        # 3. GET /intelligence/blacklist/lookup
        self.assertEqual(
            c.get("intelligence/blacklist/lookup?indicator_type=domain&value=bl-api.example").json()["status"],
            "Confirmed Blacklisted",
        )
        # 4. PUT /intelligence/indicators/status
        r = c.put(
            "intelligence/indicators/status",
            json={
                "indicator_type": "domain",
                "value": "bl-api.example",
                "status": "Under Monitoring",
                "notes": "Synthetic monitoring note",
            },
        )
        self.assertEqual(r.status_code, 200)
        # 5. GET /intelligence/indicators/status
        self.assertEqual(c.get("intelligence/indicators/status").json()["total"], 1)
        # 6. POST /intelligence/correlation/lookalikes
        r = c.post(
            "intelligence/correlation/lookalikes",
            json={"candidates": ["bl-api.xyz"], "references": ["bl-api.example"]},
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["total_leads"], 1)
        # 7. POST /intelligence/infrastructure/correlate
        r = c.post(
            "intelligence/infrastructure/correlate",
            json={
                "records": [
                    {"host": "x.example", "ips": ["192.0.2.9"]},
                    {"host": "y.example", "ips": ["192.0.2.9"]},
                ]
            },
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["total_relations"], 1)
        # 8. GET /intelligence/infrastructure/relations
        self.assertEqual(c.get("intelligence/infrastructure/relations").json()["total"], 1)
        # 9. POST /collection/website (disabled by default)
        r = c.post("collection/website", json={"url": "https://public.example"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "disabled")
        jid = r.json()["job_id"]
        # 10. POST /collection/domain (disabled by default)
        r = c.post("collection/domain", json={"host": "public.example"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["availability"], "disabled")
        # 11. GET /collection/jobs
        self.assertEqual(c.get("collection/jobs").json()["total"], 1)
        # 12. GET /collection/jobs/{job_id}
        self.assertEqual(c.get(f"collection/jobs/{jid}").status_code, 200)
        self.assertEqual(c.get("collection/jobs/missing").status_code, 404)
        # 13. POST /collection/jobs/{job_id}/cancel
        self.assertEqual(c.post(f"collection/jobs/{jid}/cancel").status_code, 200)
        self.assertEqual(c.post("collection/jobs/missing/cancel").status_code, 404)
