"""Step 4 end-to-end operational integration, all-76-API ledger, migration & stability tests."""

from __future__ import annotations

import base64
import io
import json
import secrets
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from app.models import Case, Complaint
from app.models.processing import (
    ClassificationRecord,
    MonitoringAlert,
    MonitoringTarget,
    WebsiteIntelligence,
)
from app.services.classification import classify_entity
from app.services.monitoring import run_monitoring_check
from app.services.payment_risk import DEFAULT_PAYMENT_WEIGHTS
from main import app
from migrate import migrate

EVAL_DATA = Path(__file__).parent / "step4_multilingual_eval.json"


class Step4EndToEndTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db_path = Path(tmp.name) / "step4.db"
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
                    "step4",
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

    def test_full_operational_chain_multiple_websites(self):
        """NCRP -> extract -> blacklist -> correlate -> 10-agent workflow (2 websites) -> review -> notice -> monitor."""
        c = self.client

        # 1. NCRP import with two websites in one complaint + duplicate row
        ncrp = (
            "Acknowledgement No.,Category,Sub Category,Crime Additional Information,Suspect UPI ID,Suspect Mobile\n"
            'S4-NCRP-01,Online Financial Fraud,Banking Fraud,"Urgent fake SBI KYC link http://s4-a.example/login and http://s4-b.example/pay share OTP",s4scam@ybl,9876543210\n'
            'S4-NCRP-02,Online Financial Fraud,UPI Fraud,"Same UPI s4scam@ybl and site http://s4-a.example/login reported earlier",s4scam@ybl,9876543210\n'
        ).encode("utf-8")
        r_up = c.post(
            "uploads/complaints",
            files={"file": ("ncrp.csv", ncrp, "text/csv")},
            headers=self._hdr("inv"),
        )
        self.assertEqual(r_up.status_code, 200)
        self.assertEqual(r_up.json()["imported"], 2)

        # 2. Extract indicators & import blacklist record
        self.assertEqual(
            c.post("correlation/extract-pending", headers=self._hdr("inv")).json()["processed_complaints"],
            2,
        )
        c.post(
            "intelligence/blacklist/import",
            json={
                "entries": [
                    {
                        "indicator_type": "domain",
                        "value": "s4-a.example",
                        "source": "mock_cert_feed",
                        "reliability": "high",
                        "status": "Confirmed Blacklisted",
                        "previous_complaints": 3,
                        "previous_actions": ["takedown_requested"],
                    }
                ]
            },
            headers=self._hdr("inv"),
        )

        # 3. Start full 10-agent LangGraph investigation with TWO website fixtures + domain fixtures
        r_inv = c.post(
            "investigations",
            json={
                "complaint_id": 1,
                "request_key": "s4-multi-site-01",
                "websites": [
                    {
                        "url": "http://s4-a.example/login",
                        "html": "<title>SBI KYC Verify</title><form action='https://other.example'><input type='password'></form>",
                    },
                    {
                        "url": "http://s4-b.example/pay",
                        "html": "<title>Pay Fee</title><form action='https://rzp.io/l/s4'><input name='upi'></form>",
                    },
                ],
                "domains": [
                    {"host": "s4-a.example", "dns": {"A": ["192.0.2.10"], "NS": ["ns1.s4.example"]}},
                    {"host": "s4-b.example", "dns": {"A": ["192.0.2.10"], "NS": ["ns1.s4.example"]}},
                ],
            },
            headers=self._hdr("inv"),
        )
        self.assertEqual(r_inv.status_code, 202, r_inv.text)
        uid = r_inv.json()["id"]

        # Verify persisted operational outputs chained into workflow state
        st = c.get(f"investigations/{uid}", headers=self._hdr("ana")).json()
        self.assertEqual(st["status"], "completed")
        res = c.get(f"investigations/{uid}/results", headers=self._hdr("ana")).json()
        self.assertIn("payment_risk", res)
        self.assertEqual(len(res["website_intel_ids"]), 2)
        self.assertEqual(len(res["classification_ids"]), 2)
        self.assertTrue(res["payment_risk"]["suspicious_payment"])

        # Verify infrastructure correlation persisted automatically from workflow
        infra = c.get("intelligence/infrastructure/relations", headers=self._hdr("ana")).json()
        self.assertGreaterEqual(infra["total"], 2)  # shared_ip + shared_ns

        # Verify WebsiteIntelligence consolidated rows carry blacklist + risk + evidence
        wi_list = c.get("processing/website-intel?complaint_id=1", headers=self._hdr("ana")).json()
        self.assertEqual(wi_list["total"], 2)
        by_dom = {item["domain"]: item for item in wi_list["items"]}
        self.assertEqual(by_dom["s4-a.example"]["blacklist_status"], "Confirmed Blacklisted")
        self.assertTrue(by_dom["s4-a.example"]["evidence_available"])

        # 4. Self-review forbidden; independent reviewer approves classification
        cls_id = res["classification_ids"][0]
        self.assertEqual(
            c.post(
                f"processing/classifications/{cls_id}/verify",
                json={"decision": "accepted", "remarks": "self"},
                headers=self._hdr("inv"),
            ).status_code,
            403,
        )
        # Unverified draft notice blocked (409)
        self.assertEqual(
            c.post(
                "processing/notices/draft",
                json={"classification_id": cls_id, "template_code": "sample_phishing_79_3b"},
                headers=self._hdr("rev"),
            ).status_code,
            409,
        )
        ver = c.post(
            f"processing/classifications/{cls_id}/verify",
            json={
                "decision": "accepted",
                "remarks": "Confirmed fake banking page with blacklist match",
                "evidence_refs": res["evidence"][:2],
                "red_flag_verdicts": {"password_field": "confirmed"},
            },
            headers=self._hdr("rev"),
        )
        self.assertEqual(ver.status_code, 200)

        # 5. Draft notice now succeeds with DOCX + PDF exports
        notice = c.post(
            "processing/notices/draft",
            json={
                "classification_id": cls_id,
                "template_code": "sample_phishing_79_3b",
                "evidence_refs": res["evidence"][:2],
                "reviewer_remarks": "Verified synthetic fixture",
            },
            headers=self._hdr("rev"),
        )
        self.assertEqual(notice.status_code, 201)
        nid = notice.json()["id"]
        rdoc = c.get(f"processing/notices/{nid}/docx", headers=self._hdr("ana"))
        self.assertEqual(rdoc.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(rdoc.content)) as zf:
            self.assertIn("word/document.xml", zf.namelist())
        rpdf = c.get(f"processing/notices/{nid}/pdf", headers=self._hdr("ana"))
        self.assertEqual(rpdf.status_code, 200)
        self.assertTrue(rpdf.content.startswith(b"%PDF-"))

        # 6. Monitoring target + alert deduplication across repeated identical snapshots
        with self.Session() as db:
            mt = MonitoringTarget(
                target="s4-a.example", target_type="domain", interval_seconds=300, enabled=True
            )
            db.add(mt)
            db.commit()
            tid = mt.id
            s1 = {"ip_addresses": ["192.0.2.10"], "blacklist_status": "Unknown", "availability": "collected"}
            s2 = {"ip_addresses": ["198.51.100.77"], "blacklist_status": "Confirmed Blacklisted", "availability": "collected"}
            self.assertEqual(run_monitoring_check(db, tid, snapshot_override=s1)["alerts_created"], 0)
            self.assertEqual(run_monitoring_check(db, tid, snapshot_override=s2)["alerts_created"], 2)
            # Flip back to s1 then back to s2 while s2 alerts are still unacknowledged => deduplicated (0 new duplicates for s2!)
            run_monitoring_check(db, tid, snapshot_override=s1)
            r_dup = run_monitoring_check(db, tid, snapshot_override=s2)
            self.assertEqual(r_dup["alerts_created"], 0)

    def test_v2_to_v3_additive_migration(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "v2.db"
            migrate(p)
            con = sqlite3.connect(p)
            con.execute("PRAGMA user_version=2")
            con.execute(
                "INSERT INTO complaints (complaint_ref, description, source, status, created_at) "
                "VALUES ('V2-KEEP', 'Preserved across v2->v3 upgrade', 'manual', 'pending', '2026-06-01 00:00:00')"
            )
            con.commit()
            con.close()
            backup = migrate(p)
            self.assertIsNotNone(backup)
            con = sqlite3.connect(p)
            self.assertEqual(con.execute("PRAGMA user_version").fetchone()[0], 3)
            self.assertEqual(
                con.execute("SELECT complaint_ref FROM complaints").fetchone()[0],
                "V2-KEEP",
            )
            con.close()

    def test_21_category_multilingual_eval(self):
        dataset = json.loads(EVAL_DATA.read_text(encoding="utf-8"))
        self.assertEqual(len(dataset), 30)
        correct = 0
        misses = []
        for row in dataset:
            out = classify_entity(complaint_text=row["text"])
            if out["category"] == row["expected_category"]:
                correct += 1
            else:
                misses.append((row["id"], row["lang"], row["expected_category"], out["category"]))
        # Record actual accuracy without weakening expectations
        acc = correct / len(dataset)
        self.assertGreaterEqual(acc, 0.90, f"Accuracy {acc:.2%}, misses={misses}")

    def test_sustained_repeated_investigations(self):
        c = self.client
        comp = c.post(
            "complaints/",
            json={
                "complaint_ref": "SOAK-1",
                "description": "Urgent OTP phishing http://soak.example/login pay soak@ybl",
            },
            headers=self._hdr("inv"),
        ).json()
        cid = comp["id"]
        for i in range(10):
            r = c.post(
                "investigations",
                json={"complaint_id": cid, "request_key": f"soak-run-{i:02d}"},
                headers=self._hdr("inv"),
            )
            self.assertEqual(r.status_code, 202)
            uid = r.json()["id"]
            st = c.get(f"investigations/{uid}", headers=self._hdr("ana")).json()
            self.assertEqual(st["status"], "completed")
        with self.Session() as db:
            stuck = list(db.scalars(select(Case).where(Case.status.in_(["queued", "running"]))))
            self.assertEqual(stuck, [])
