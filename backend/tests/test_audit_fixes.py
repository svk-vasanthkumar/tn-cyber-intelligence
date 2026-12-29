"""Focused regression tests for Step 1 backend audit fixes."""

from __future__ import annotations

import tempfile
import threading
import time
import unittest
from collections import deque
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

from app.agents.correlation_agent import CorrelationAgent
from app.agents.domain import Domain, analyze_domain, relationships
from app.agents.payment import checksum, extract_vpas
from app.agents.website import Website, inspect_site
from app.core.database import Base, enable_foreign_keys
from app.core.security import attempts
from app.models import Case, Complaint
from app.models.workflow import Step
from app.services.correlation_service import get_correlations
from app.services.evidence import store
from app.services.indicator_service import extract_complaint_indicators
from app.services.upload_service import process_complaint_upload
from app.services.workflow import (
    _get_graph,
    _submit_bounded,
    execute,
    recover_interrupted,
)
from main import app


class AuditFixTests(unittest.TestCase):
    def _make_temp_session(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db_path = Path(tmp.name) / "audit_test.db"
        engine = create_engine(
            "sqlite:///" + db_path.as_posix(),
            connect_args={"check_same_thread": False, "timeout": 5.0},
        )
        event.listen(engine, "connect", enable_foreign_keys)
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        return engine, sessionmaker(engine, autoflush=False)

    def test_sqlite_wal_and_busy_timeout(self):
        engine, _ = self._make_temp_session()
        with engine.connect() as conn:
            self.assertEqual(conn.exec_driver_sql("PRAGMA foreign_keys").scalar(), 1)
            self.assertEqual(conn.exec_driver_sql("PRAGMA journal_mode").scalar(), "wal")
            self.assertEqual(conn.exec_driver_sql("PRAGMA busy_timeout").scalar(), 5000)
            # synchronous=NORMAL is 1
            self.assertEqual(conn.exec_driver_sql("PRAGMA synchronous").scalar(), 1)

    def test_rate_limit_attempts_pruned(self):
        attempts.clear()
        old = time.monotonic() - 120
        for i in range(300):
            attempts[f"198.51.100.{i % 250}-{i}"] = deque([old])
        client = TestClient(app)
        with patch("app.core.security.hasher") as fake:
            fake.verify.return_value = False
            with patch("app.core.database.SessionLocal") as _sl:
                # Login triggers pruning inside lock even if officer lookup returns None
                from app.core.database import get_db

                _, S = self._make_temp_session()

                def _override():
                    with S() as db:
                        yield db

                app.dependency_overrides[get_db] = _override
                try:
                    r = client.post(
                        "/api/v1/auth/login",
                        json={"username": "nobody", "password": "wrongpassword"},
                    )
                finally:
                    app.dependency_overrides.clear()
        self.assertEqual(r.status_code, 401)
        self.assertLess(len(attempts), 5)

    def test_body_limit_cors_and_invalid_content_length(self):
        client = TestClient(app)
        headers = {
            "Origin": "http://localhost:5173",
            "Content-Length": str(7 * 1024 * 1024),
        }
        r = client.post("/api/v1/auth/login", content=b"", headers=headers)
        self.assertEqual(r.status_code, 413)
        self.assertEqual(
            r.headers.get("access-control-allow-origin"), "http://localhost:5173"
        )
        r_bad = client.post(
            "/api/v1/auth/login",
            content=b"",
            headers={"Content-Length": "not-a-number"},
        )
        self.assertEqual(r_bad.status_code, 400)

    def test_payment_helpers_and_checksum_guard(self):
        self.assertEqual(checksum("0OIlINVALID!@#"), "invalid Base58Check")
        vpas = extract_vpas(
            "Pay upi://pay?pa=first%40ybl&pn=Demo and also second@oksbi"
        )
        self.assertEqual(vpas, ["first@ybl", "second@oksbi"])

    def test_domain_dns_case_merge_and_infra_cap(self):
        r = analyze_domain(
            Domain(
                host="merge.example",
                dns={"a": ["192.0.2.1"], "A": ["192.0.2.2"]},
            )
        )
        self.assertEqual(
            r.addresses,
            {"192.0.2.1": "documentation", "192.0.2.2": "documentation"},
        )
        with self.assertRaises(HTTPException) as ctx:
            relationships([Domain(host=f"h{i}.example") for i in range(101)])
        self.assertEqual(ctx.exception.status_code, 422)

    def test_website_default_port_not_external(self):
        same = inspect_site(
            Website(
                url="https://demo.example/login",
                html='<form action="https://demo.example:443/submit"></form>',
            )
        )
        self.assertNotIn("external_action", same.flags)
        diff = inspect_site(
            Website(
                url="https://demo.example/login",
                html='<form action="https://demo.example:8443/submit"></form>',
            )
        )
        self.assertIn("external_action", diff.flags)

    def test_sql_scoped_correlation_and_cluster_index(self):
        _, S = self._make_temp_session()
        with S() as db:
            db.add_all(
                [
                    Complaint(
                        complaint_ref="C1",
                        description="Visit https://shared.example and https://only1.example",
                    ),
                    Complaint(
                        complaint_ref="C2",
                        description="Visit https://shared.example and https://other.example",
                    ),
                    Complaint(
                        complaint_ref="C3",
                        description="Visit https://other.example and https://only3.example",
                    ),
                ]
            )
            db.commit()
            for cid in (1, 2, 3):
                extract_complaint_indicators(db, cid)
            all_corr = get_correlations(db, min_complaints=2)
            c1_corr = get_correlations(db, min_complaints=2, complaint_id=1)
            expected = [
                g for g in all_corr if any(c["complaint_id"] == 1 for c in g["complaints"])
            ]
            self.assertEqual(c1_corr, expected)
            self.assertTrue(len(c1_corr) >= 1)
            clusters = CorrelationAgent().build_clusters(all_corr)
            self.assertEqual(len(clusters), 1)
            self.assertEqual(clusters[0]["complaint_ids"], [1, 2, 3])

    def test_batch_upload_and_indicator_rerun_counts(self):
        _, S = self._make_temp_session()
        csv_raw = (
            "complaint_ref,description,source,category\n"
            "U1,Suspicious https://u1.example link,bulk,phishing\n"
            "U1,In-file duplicate ref,bulk,phishing\n"
            "U2,tiny,bulk,other\n"
            "U3,Another https://u3.example scam,bulk,payment\n"
        ).encode("utf-8")
        with S() as db:
            res1 = process_complaint_upload(db, "batch.csv", csv_raw)
            self.assertEqual(
                (res1.imported, res1.duplicates, res1.invalid), (2, 1, 1)
            )
            # Re-uploading hits DB duplicates
            res2 = process_complaint_upload(db, "batch.csv", csv_raw)
            self.assertEqual(
                (res2.imported, res2.duplicates, res2.invalid), (0, 3, 1)
            )
            ex1 = extract_complaint_indicators(db, 1)
            self.assertEqual(ex1["newly_saved"], 2)
            self.assertEqual(ex1["duplicates"], 0)
            ex2 = extract_complaint_indicators(db, 1)
            self.assertEqual(ex2["newly_saved"], 0)
            self.assertEqual(ex2["duplicates"], 2)

    def test_compiled_graph_reused(self):
        g1 = _get_graph()
        g2 = _get_graph()
        self.assertIs(g1, g2)

    def test_recover_interrupted_only_running(self):
        _, S = self._make_temp_session()
        with S() as db:
            db.add(Complaint(complaint_ref="REC", description="Recovery test case"))
            db.flush()
            c_run = Case(complaint_id=1, status="running", result={"failed_agents": []})
            c_q = Case(complaint_id=1, status="queued")
            c_ok = Case(complaint_id=1, status="completed")
            db.add_all([c_run, c_q, c_ok])
            db.commit()
            count = recover_interrupted(db)
            self.assertEqual(count, 1)
            db.refresh(c_run)
            db.refresh(c_q)
            db.refresh(c_ok)
            self.assertEqual(c_run.status, "failed")
            self.assertTrue(c_run.result["interrupted"])
            self.assertIn("interrupted", c_run.result["failed_agents"])
            self.assertEqual(c_q.status, "queued")
            self.assertEqual(c_ok.status, "completed")

    @patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"})
    def test_website_findings_incorporated_into_payment(self):
        _, S = self._make_temp_session()
        with S() as db:
            db.add(
                Complaint(
                    complaint_ref="WP1",
                    description="Please inspect this link https://wp.example/portal",
                )
            )
            db.flush()
            case = Case(complaint_id=1)
            db.add(case)
            db.flush()
            html = (
                b'<form action="https://other.example/pay">'
                b'<input name="upi" value="trap@ybl">'
                b"<p>upi://pay?pa=trap%40ybl</p></form>"
            )
            store(db, case.id, "synthetic_html", "https://wp.example/portal", html)
            db.commit()
            execute(db, case.id)
            db.refresh(case)
            self.assertEqual(case.status, "completed")
            self.assertIn("payment", case.result)
            self.assertIn("trap@ybl", case.result["payment"]["identifiers"])
            self.assertIn(
                "https://wp.example/portal",
                case.result["payment"]["website_payment_forms"],
            )
            self.assertIn("website_payment_form", case.result["payment"]["flags"])

    def test_cancel_stops_retry_attempt(self):
        _, S = self._make_temp_session()
        with S() as db:
            db.add(
                Complaint(
                    complaint_ref="CAN1",
                    description="Test cancellation during retry demo@ybl",
                )
            )
            db.flush()
            case = Case(complaint_id=1)
            db.add(case)
            db.commit()
            uid = case.id

            def cancel_then_fail(_data):
                with S() as other:
                    c = other.get(Case, uid)
                    c.status = "cancelled"
                    other.commit()
                raise ConnectionError("simulated transient failure")

            with (
                patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"}),
                patch("app.services.workflow.analyze", side_effect=cancel_then_fail) as mock,
            ):
                execute(db, uid)
                self.assertEqual(mock.call_count, 1)
            step = db.scalar(select(Step).filter_by(case_id=uid, name="context"))
            self.assertEqual(step.status, "cancelled")
            self.assertEqual(step.attempts, 1)

    def test_submit_bounded_cancels_on_timeout(self):
        release = threading.Event()
        with self.assertRaises(TimeoutError):
            _submit_bounded(lambda: release.wait(5), limit=0.05)
        release.set()
