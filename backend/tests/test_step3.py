"""Comprehensive tests for Step 3 intelligence processing B(h)-B(l), B(o), B(p), C and D."""

from __future__ import annotations

import io
import secrets
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.agents.risk import assess_website_risk
from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from app.models import Case, Complaint
from app.models.processing import MonitoringTarget
from app.services.classification import classify_entity, list_categories, register_category
from app.services.monitoring import (
    cancel_monitoring_target,
    compute_snapshot_changes,
    recover_interrupted_monitoring,
    run_monitoring_check,
)
from app.services.payment_risk import DEFAULT_PAYMENT_WEIGHTS, score_payment_risk
from main import app
from migrate import migrate


class Step3Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db_path = Path(tmp.name) / "step3.db"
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
                    "TN_MONITORING_ENABLED": "0",
                },
            )
        )
        attempts.clear()
        self.client = self.enterContext(
            TestClient(app, base_url="http://testserver/api/v1/")
        )
        self.password = secrets.token_urlsafe(20)
        with self.Session() as db:
            for user, role in (
                ("admin", "administrator"),
                ("inv", "investigator"),
                ("rev", "reviewer"),
                ("ana", "analyst"),
            ):
                enroll(
                    db,
                    NewOfficer(username=user, password=self.password, role=role),
                    "step3",
                )
        self.tokens = {}
        for user in ("admin", "inv", "rev", "ana"):
            r = self.client.post(
                "auth/login", json={"username": user, "password": self.password}
            )
            self.assertEqual(r.status_code, 200)
            self.tokens[user] = r.json()["access_token"]

    def _hdr(self, user: str) -> dict[str, str]:
        return {"Authorization": "Bearer " + self.tokens[user]}

    # --- B(h) Separate weighted payment risk engine (16 flags) ---
    def test_bh_payment_risk_16_flags_and_unknown_neutral(self):
        self.assertEqual(len(DEFAULT_PAYMENT_WEIGHTS), 16)
        empty = score_payment_risk({})
        self.assertEqual(empty["payment_risk_pct"], 0.0)
        self.assertEqual(empty["red_flag_count"], 0)
        self.assertEqual(empty["suspicious_payment"], False)
        self.assertEqual(empty["illegal_or_unauthorised_gateway"], "Unknown")

        rich = score_payment_risk(
            {
                "payment_methods": ["upi_qr", "gift_card", "crypto", "international_payment"],
                "flags": [
                    "anonymous_transfer_indicator",
                    "unrelated_beneficiary",
                    "multiple_payment_identifiers",
                    "gateway_domain_mismatch",
                    "suspicious_payment_redirect",
                    "advance_fee",
                    "repeated_mention",
                    "invalid_payment_uri",
                ],
                "identifiers": {"personal1@ybl": "ybl", "second@oksbi": "oksbi"},
                "wallet_checks": {"1BoatSLRHtKNngkdXEeobR76b53LETtpyT": "valid Base58Check"},
                "gateway_domains": ["rzp.io"],
                "beneficiaries": [],
                "payment_links": ["upi://pay?pa=personal1@ybl"],
                "shared": ["personal1@ybl"],
            },
            text="Urgent! Pay via razorpay immediately!",
        )
        self.assertGreaterEqual(rich["red_flag_count"], 12)
        self.assertGreater(rich["payment_risk_pct"], 60.0)
        self.assertTrue(rich["anonymous_payment"])
        self.assertEqual(rich["illegal_or_unauthorised_gateway"], "Requires Verification")
        self.assertEqual(rich["beneficiary_visibility"], "unidentified")

    # --- B(i), B(j) Website risk assessment + separate metrics ---
    def test_bi_bj_website_risk_profile(self):
        res = assess_website_risk(
            website_flags=["http_only", "password_field", "external_action"],
            domain_flags=["recent_registration", "punycode"],
            payment_risk_pct=80.0,
            blacklist_status="Confirmed Blacklisted",
            previous_complaints=3,
            previous_actions=["takedown_requested"],
            lookalike_count=1,
            redirect_count=2,
            infra_relation_types=["shared_ip"],
            context_flags=["urgency"],
        )
        self.assertEqual(res["risk_level"], "Critical")
        self.assertGreater(res["red_flag_count"], 5)
        self.assertGreater(res["applicable_criteria"], 20)
        self.assertGreater(res["red_flag_pct"], 0)
        self.assertIn("NOT fraud probabilities", res["interpretation"])

    # --- B(k) 21-category taxonomy + Tamil/Tanglish + zero fabricated confidence ---
    def test_bk_taxonomy_tamil_tanglish_and_benign(self):
        cats = {c["code"] for c in list_categories()}
        self.assertGreaterEqual(len(cats), 21)
        self.assertIn("fake_government", cats)
        self.assertIn("loan_scam", cats)
        self.assertIn("job_recruitment_scam", cats)
        self.assertIn("benign_legitimate", cats)

        ta_bank = classify_entity(complaint_text="உங்கள் வங்கி கணக்கு முடக்கப்படும் உடனே ஓடிபி அனுப்பவும்")
        self.assertEqual(ta_bank["category"], "fake_banking_financial")
        self.assertIsNone(ta_bank["ai_confidence"])

        tg_job = classify_entity(complaint_text="Part time velai ku munpanam anupunga")
        self.assertEqual(tg_job["category"], "job_recruitment_scam")

        ta_loan = classify_entity(complaint_text="உடனடி கடன் தருவதாக பணம் கேட்டார்கள்")
        self.assertEqual(ta_loan["category"], "loan_scam")

        benign = classify_entity(
            complaint_text="I received a normal refund from the store after returning shoes."
        )
        self.assertEqual(benign["category"], "benign_legitimate")

        register_category("custom_telecom_scam", "Telecom Scam")
        self.assertIn("custom_telecom_scam", {c["code"] for c in list_categories()})

    # --- B(p) Monitoring diff, anti-overlap, cancel & restart recovery ---
    def test_bp_monitoring_changes_cancel_and_recovery(self):
        with self.Session() as db:
            t = MonitoringTarget(
                target="mon.example", target_type="domain", interval_seconds=300, enabled=True
            )
            db.add(t)
            db.commit()
            tid = t.id

            snap1 = {
                "ip_addresses": ["192.0.2.1"],
                "dns_records": {"A": ["192.0.2.1"]},
                "hosting": "HostA",
                "registrar": "RegA",
                "tls_cert_sha256": "aaa",
                "content_sha256": "111",
                "payment_gateways": ["rzp.io"],
                "payment_identifiers": ["a@ybl"],
                "related_domains": ["ns1.example"],
                "blacklist_status": "Unknown",
                "availability": "collected",
            }
            snap2 = {
                **snap1,
                "ip_addresses": ["198.51.100.9"],
                "blacklist_status": "Confirmed Blacklisted",
                "payment_identifiers": ["b@ybl"],
            }
            self.assertEqual(compute_snapshot_changes(snap1, snap1), [])
            r1 = run_monitoring_check(db, tid, snapshot_override=snap1)
            self.assertEqual(r1["alerts_created"], 0)
            r2 = run_monitoring_check(db, tid, snapshot_override=snap2)
            self.assertEqual(r2["alerts_created"], 3)

            # Restart recovery
            t_stale = db.get(MonitoringTarget, tid)
            t_stale.running = True
            db.commit()
            self.assertEqual(recover_interrupted_monitoring(db), 1)
            db.refresh(t_stale)
            self.assertFalse(t_stale.running)
            self.assertEqual(t_stale.last_status, "interrupted")

            # Cancellation
            cancelled = cancel_monitoring_target(db, tid)
            self.assertFalse(cancelled.enabled)
            self.assertEqual(cancelled.last_status, "cancelled")

    # --- Full end-to-end test of ALL 26 new APIs + B(l) independent review + B(o) DOCX/PDF + C exports ---
    def test_all_step3_apis_and_independent_review(self):
        c = self.client

        # 1. Admin-only scoring config versioning
        cfg_body = {
            "version_tag": "pay-custom-v2",
            "scope": "payment",
            "weights": {**DEFAULT_PAYMENT_WEIGHTS, "advance_fee_request": 20},
            "thresholds": [20, 45, 70],
            "activate": True,
            "notes": "Step 3 test config",
        }
        self.assertEqual(
            c.post("processing/scoring-configs", json=cfg_body, headers=self._hdr("inv")).status_code,
            403,
        )
        r = c.post("processing/scoring-configs", json=cfg_body, headers=self._hdr("admin"))
        self.assertEqual(r.status_code, 201)
        self.assertEqual(
            c.post("processing/scoring-configs", json=cfg_body, headers=self._hdr("admin")).status_code,
            409,
        )
        cfgs = c.get("processing/scoring-configs?scope=payment", headers=self._hdr("ana")).json()
        self.assertEqual(cfgs[0]["version_tag"], "pay-custom-v2")

        # 2. Taxonomy APIs
        self.assertGreaterEqual(len(c.get("processing/taxonomy", headers=self._hdr("ana")).json()), 21)
        self.assertEqual(
            c.post(
                "processing/taxonomy",
                json={"code": "fake_scholarship", "label": "Fake Scholarship Scam"},
                headers=self._hdr("admin"),
            ).status_code,
            201,
        )

        # 3. Consolidated website intelligence record (C) — multiple websites per complaint
        comp = c.post(
            "complaints/",
            json={
                "complaint_ref": "S3-001",
                "description": "Fake SBI KYC link https://sbi-kyc-syn.example and https://pay-syn.example advance fee",
            },
            headers=self._hdr("inv"),
        ).json()
        cid = comp["id"]

        for url in ("https://sbi-kyc-syn.example/login", "https://pay-syn.example/checkout"):
            r = c.post(
                "processing/website-intel",
                json={
                    "complaint_id": cid,
                    "original_url": url,
                    "website_flags": ["http_only", "password_field"],
                    "payment_result": {
                        "payment_methods": ["upi"],
                        "flags": ["advance_fee"],
                        "identifiers": {"scam@ybl": "ybl"},
                    },
                    "blacklist_status": "Reported",
                },
                headers=self._hdr("inv"),
            )
            self.assertEqual(r.status_code, 201, r.text)
        wi_list = c.get(f"processing/website-intel?complaint_id={cid}", headers=self._hdr("ana")).json()
        self.assertEqual(wi_list["total"], 2)
        wid = wi_list["items"][0]["id"]
        self.assertEqual(c.get(f"processing/website-intel/{wid}", headers=self._hdr("ana")).status_code, 200)
        self.assertEqual(c.get("processing/website-intel/missing", headers=self._hdr("ana")).status_code, 404)

        # Export CSV, XLSX, JSON
        for fmt, sig in (("csv", b"original_url"), ("xlsx", b"PK"), ("json", b"sbi-kyc-syn.example")):
            rexp = c.get(f"processing/website-intel/export?format={fmt}", headers=self._hdr("ana"))
            self.assertEqual(rexp.status_code, 200)
            self.assertIn(sig, rexp.content)

        # 4. Classification & B(l) independent human verification
        cls_res = c.post(
            "processing/classifications",
            json={
                "target_url_or_handle": "https://sbi-kyc-syn.example/login",
                "website_intel_id": wid,
                "complaint_text": comp["description"],
                "website_flags": ["password_field"],
            },
            headers=self._hdr("inv"),
        )
        self.assertEqual(cls_res.status_code, 201)
        cls_id = cls_res.json()["id"]

        # Draft notice MUST be rejected (409) before human verification!
        self.assertEqual(
            c.post(
                "processing/notices/draft",
                json={"classification_id": cls_id, "template_code": "sample_phishing_79_3b"},
                headers=self._hdr("inv"),
            ).status_code,
            409,
        )

        # Creator cannot self-verify (403)
        self.assertEqual(
            c.post(
                f"processing/classifications/{cls_id}/verify",
                json={"decision": "accepted", "remarks": "self attempt"},
                headers=self._hdr("inv"),
            ).status_code,
            403,
        )

        # Independent reviewer modifies category & records per-flag verdicts
        ver = c.post(
            f"processing/classifications/{cls_id}/verify",
            json={
                "decision": "modified",
                "selected_category": "fake_banking_financial",
                "remarks": "Verified banking impersonation page with evidence.",
                "evidence_refs": ["EV-001"],
                "red_flag_verdicts": {"password_field": "confirmed", "http_only": "confirmed"},
                "approve_enforcement_recommendation": False,
            },
            headers=self._hdr("rev"),
        )
        self.assertEqual(ver.status_code, 200, ver.text)
        self.assertFalse(ver.json()["enforcement_approved"])
        detail = c.get(f"processing/classifications/{cls_id}", headers=self._hdr("ana")).json()
        self.assertEqual(detail["ai_category"], "fake_banking_financial")
        self.assertEqual(len(detail["review_history"]), 1)
        self.assertEqual(c.get("processing/classifications", headers=self._hdr("ana")).json()["total"], 1)

        # 5. Draft Section 79(3)(b) notice templates + draft generation + DOCX & PDF exports
        tpls = c.get("processing/notice-templates", headers=self._hdr("ana")).json()
        self.assertGreaterEqual(len(tpls), 2)
        self.assertEqual(
            c.post(
                "processing/notice-templates",
                json={
                    "code": "custom_bank_draft",
                    "name": "Custom Bank Draft",
                    "subject_template": "DRAFT {draft_ref}",
                    "body_template": "{disclaimer} Target: {target} Category: {category}",
                },
                headers=self._hdr("admin"),
            ).status_code,
            201,
        )
        notice = c.post(
            "processing/notices/draft",
            json={
                "classification_id": cls_id,
                "template_code": "sample_phishing_79_3b",
                "reviewer_remarks": "Verified synthetic fixture",
                "evidence_refs": ["EV-001"],
            },
            headers=self._hdr("rev"),
        )
        self.assertEqual(notice.status_code, 201, notice.text)
        nid = notice.json()["id"]
        self.assertEqual(notice.json()["status"], "draft_requires_legal_approval")
        self.assertEqual(c.get("processing/notices", headers=self._hdr("ana")).json()["total"], 1)

        # Verify valid DOCX ZIP structure
        rdoc = c.get(f"processing/notices/{nid}/docx", headers=self._hdr("ana"))
        self.assertEqual(rdoc.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(rdoc.content)) as zf:
            self.assertIn("word/document.xml", zf.namelist())
            xml_text = zf.read("word/document.xml").decode("utf-8")
            self.assertIn("DRAFT ONLY", xml_text)
        # Verify valid PDF
        rpdf = c.get(f"processing/notices/{nid}/pdf", headers=self._hdr("ana"))
        self.assertEqual(rpdf.status_code, 200)
        self.assertTrue(rpdf.content.startswith(b"%PDF-"))

        # 6. Monitoring APIs
        mt = c.post(
            "monitoring/targets",
            json={"target": "sbi-kyc-syn.example", "target_type": "domain", "interval_seconds": 600},
            headers=self._hdr("inv"),
        )
        self.assertEqual(mt.status_code, 201)
        tid = mt.json()["id"]
        self.assertEqual(
            c.post(
                "monitoring/targets",
                json={"target": "sbi-kyc-syn.example", "target_type": "domain"},
                headers=self._hdr("inv"),
            ).status_code,
            409,
        )
        self.assertEqual(c.get("monitoring/targets", headers=self._hdr("ana")).json()["total"], 1)
        self.assertEqual(
            c.patch(f"monitoring/targets/{tid}", json={"enabled": True}, headers=self._hdr("inv")).status_code,
            200,
        )
        self.assertEqual(
            c.post(f"monitoring/targets/{tid}/run", headers=self._hdr("inv")).json()["status"],
            "disabled",
        )
        self.assertEqual(c.get(f"monitoring/targets/{tid}/snapshots", headers=self._hdr("ana")).status_code, 200)
        self.assertEqual(c.get("monitoring/alerts", headers=self._hdr("ana")).status_code, 200)
        self.assertEqual(c.get("monitoring/alerts/export?format=csv", headers=self._hdr("ana")).status_code, 200)
        self.assertEqual(c.get("monitoring/alerts/export?format=xlsx", headers=self._hdr("ana")).status_code, 200)
        self.assertEqual(c.post(f"monitoring/targets/{tid}/cancel", headers=self._hdr("inv")).status_code, 200)

        # 7. Self-review prohibition on investigations endpoint (B(l))
        with patch("app.api.investigations.run"):
            inv_case = c.post("investigations", json={"complaint_id": cid}, headers=self._hdr("inv")).json()
        with self.Session() as db:
            row = db.get(Case, inv_case["id"])
            row.status = "completed"
            db.commit()
        self.assertEqual(
            c.post(
                f"investigations/{inv_case['id']}/review",
                json={"decision": "returned", "comment": "creator self-review attempt"},
                headers=self._hdr("inv"),
            ).status_code,
            403,
        )
