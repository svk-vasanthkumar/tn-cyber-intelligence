import io
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from app.models.complaint import Complaint
from app.models.workflow import Audit
from main import app
from migrate import migrate


class Step1CoreTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "isolated_step1.db"
        migrate(path)
        engine = create_engine(
            "sqlite:///" + path.as_posix(), connect_args={"check_same_thread": False}
        )
        event.listen(engine, "connect", enable_foreign_keys)
        self.addCleanup(engine.dispose)
        self.session = sessionmaker(engine, autoflush=False)

        def db():
            with self.session() as s:
                yield s

        app.dependency_overrides[get_db] = db
        self.addCleanup(app.dependency_overrides.clear)
        self.enterContext(patch("main.engine", engine))
        self.enterContext(patch("app.api.health.engine", engine))
        self.enterContext(patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"}))
        attempts.clear()

        self.c = self.enterContext(
            TestClient(app, base_url="http://testserver/api/v1/")
        )
        self.password = secrets.token_urlsafe(20)
        with self.session() as s:
            enroll(
                s,
                NewOfficer(
                    username="admin.one", password=self.password, role="administrator"
                ),
                "bootstrap",
            )

    def login(self, username: str, password: str | None = None) -> str:
        r = self.c.post(
            "auth/login",
            json={"username": username, "password": password or self.password},
        )
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["access_token"]

    def test_officer_directory_lifecycle_and_guards(self):
        c = self.c
        self.assertEqual(c.get("auth/officers").status_code, 401)
        admin_tok = self.login("admin.one")
        admin_hdr = {"Authorization": f"Bearer {admin_tok}"}

        for uname, role in [
            ("inv.alpha", "investigator"),
            ("rev.beta", "reviewer"),
            ("analyst.gamma", "analyst"),
        ]:
            r = c.post(
                "auth/officers",
                headers=admin_hdr,
                json={"username": uname, "password": self.password, "role": role},
            )
            self.assertEqual(r.status_code, 201, r.text)

        # Search and filter
        res = c.get("auth/officers?q=alpha", headers=admin_hdr)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["total"], 1)
        self.assertEqual(body["active_admins"], 1)
        self.assertEqual(body["items"][0]["username"], "inv.alpha")

        # Non-admin denied
        inv_tok = self.login("inv.alpha")
        inv_hdr = {"Authorization": f"Bearer {inv_tok}"}
        self.assertEqual(c.get("auth/officers", headers=inv_hdr).status_code, 403)
        self.assertEqual(
            c.patch("auth/officers/rev.beta", headers=inv_hdr, json={"active": False}).status_code,
            403,
        )
        self.assertEqual(
            c.post(
                "auth/officers/rev.beta/reset-password",
                headers=inv_hdr,
                json={"password": "new-secure-passphrase-123"},
            ).status_code,
            403,
        )

        # Self-protection & last active admin protection
        self.assertEqual(
            c.patch("auth/officers/admin.one", headers=admin_hdr, json={"active": False}).status_code,
            409,
        )
        self.assertEqual(
            c.patch("auth/officers/admin.one", headers=admin_hdr, json={"role": "reviewer"}).status_code,
            409,
        )

        # Change role revokes existing sessions
        r = c.patch("auth/officers/inv.alpha", headers=admin_hdr, json={"role": "analyst"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["role"], "analyst")
        self.assertEqual(r.json()["active_sessions"], 0)
        self.assertEqual(c.get("complaints/", headers=inv_hdr).status_code, 401)

        # Deactivate blocks login & revokes sessions
        rev_tok = self.login("rev.beta")
        rev_hdr = {"Authorization": f"Bearer {rev_tok}"}
        r = c.patch("auth/officers/rev.beta", headers=admin_hdr, json={"active": False})
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json()["active"])
        self.assertEqual(c.get("complaints/", headers=rev_hdr).status_code, 401)
        self.assertEqual(
            c.post("auth/login", json={"username": "rev.beta", "password": self.password}).status_code,
            401,
        )

        # Reactivate allows login again
        r = c.patch("auth/officers/rev.beta", headers=admin_hdr, json={"active": True})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["active"])
        self.login("rev.beta")

        # Password reset validates length, revokes sessions, logs audit
        gamma_tok = self.login("analyst.gamma")
        gamma_hdr = {"Authorization": f"Bearer {gamma_tok}"}
        self.assertEqual(
            c.post(
                "auth/officers/analyst.gamma/reset-password",
                headers=admin_hdr,
                json={"password": "short"},
            ).status_code,
            422,
        )
        new_pw = "cedar-harbor-beacon-739"
        r = c.post(
            "auth/officers/analyst.gamma/reset-password",
            headers=admin_hdr,
            json={"password": new_pw},
        )
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["sessions_revoked"], 1)
        self.assertEqual(c.get("complaints/", headers=gamma_hdr).status_code, 401)
        self.assertEqual(
            c.post("auth/login", json={"username": "analyst.gamma", "password": self.password}).status_code,
            401,
        )
        self.login("analyst.gamma", new_pw)

        with self.session() as s:
            actions = set(s.scalars(select(Audit.action)).all())
        for expected in (
            "update_role_analyst",
            "deactivate_officer",
            "activate_officer",
            "reset_password",
        ):
            self.assertIn(expected, actions)

    def test_complaint_source_metadata_persistence_and_limits(self):
        tok = self.login("admin.one")
        hdr = {"Authorization": f"Bearer {tok}"}
        payload = {
            "complaint_ref": "TN-META-001",
            "description": "Victim received fake KYC SMS asking for OTP via https://demo.example.",
            "source": "ncrp_portal",
            "category": "KYC / Phishing Fraud",
            "source_metadata": {
                "district": "Chennai",
                "language": "en",
                "suspect_upi": "scam@ybl",
                "suspect_mobile": "9876543210",
            },
        }
        r = self.c.post("complaints/", headers=hdr, json=payload)
        self.assertEqual(r.status_code, 201, r.text)
        created = r.json()
        self.assertEqual(created["source_metadata"]["district"], "Chennai")
        self.assertEqual(created["source_metadata"]["suspect_upi"], "scam@ybl")

        # Reject oversized metadata value
        bad = dict(payload, complaint_ref="TN-META-002", source_metadata={"note": "x" * 2500})
        self.assertEqual(self.c.post("complaints/", headers=hdr, json=bad).status_code, 422)

    def test_upload_preview_readonly_no_truncation_and_import_parity(self):
        tok = self.login("admin.one")
        hdr = {"Authorization": f"Bearer {tok}"}

        # Seed one existing complaint
        self.c.post(
            "complaints/",
            headers=hdr,
            json={
                "complaint_ref": "NCRP-EXIST-1",
                "description": "Existing complaint already in database for duplicate check.",
            },
        )

        # Build CSV with valid, db-dup, file-dup, short desc, oversized category, oversized desc
        oversized_cat = "C" * 120
        oversized_desc = "D" * 50005
        csv_text = "\n".join(
            [
                "Acknowledgement No.,Category,Crime Additional Information,Suspect Mobile",
                'NCRP-VALID-1,UPI Fraud,"Caller demanded OTP for https://fake-bank.example",9876543210',
                'NCRP-EXIST-1,UPI Fraud,"Should flag as database duplicate row.",',
                'NCRP-VALID-1,UPI Fraud,"Should flag as repeated within file.",',
                'NCRP-SHORT-1,UPI Fraud,"tiny",',
                f'NCRP-BIGCAT-1,{oversized_cat},"Valid description text with oversized category.",',
                f'NCRP-BIGDESC-1,UPI Fraud,"{oversized_desc}",',
            ]
        ).encode("utf-8")

        preview_res = self.c.post(
            "uploads/complaints/preview",
            headers=hdr,
            files={"file": ("batch.csv", csv_text, "text/csv")},
        )
        self.assertEqual(preview_res.status_code, 200, preview_res.text)
        preview = preview_res.json()
        self.assertEqual(preview["total_records"], 6)
        self.assertEqual(preview["valid_count"], 1)
        self.assertEqual(preview["duplicate_count"], 2)
        self.assertEqual(preview["duplicate_existing"], 1)
        self.assertEqual(preview["duplicate_in_file"], 1)
        self.assertEqual(preview["invalid_count"], 3)

        # Confirm NO silent truncation: oversized category & description are reported explicitly
        reasons = " | ".join(e["reason"] for e in preview["errors"])
        self.assertIn("Category exceeds 100 characters", reasons)
        self.assertIn("exceeds 50,000 characters", reasons)
        self.assertIn("at least 10 characters", reasons)

        # Preview MUST NOT have modified database
        with self.session() as s:
            count_after_preview = s.scalar(select(func.count()).select_from(Complaint))
        self.assertEqual(count_after_preview, 1)

        # Actual import MUST match preview counts identically
        imp_res = self.c.post(
            "uploads/complaints",
            headers=hdr,
            files={"file": ("batch.csv", csv_text, "text/csv")},
        )
        self.assertEqual(imp_res.status_code, 200, imp_res.text)
        imp = imp_res.json()
        self.assertEqual(imp["imported"], preview["valid_count"])
        self.assertEqual(imp["duplicates"], preview["duplicate_count"])
        self.assertEqual(imp["invalid"], preview["invalid_count"])
        self.assertEqual(imp["duplicate_existing"], 1)
        self.assertEqual(imp["duplicate_in_file"], 1)

        # XLSX preview test (read-only)
        wb = Workbook()
        wb.active.append(["Acknowledgement No.", "Crime Additional Information", "Category"])
        wb.active.append(["NCRP-XLSX-1", "XLSX complaint narrative with details.", "Investment Fraud"])
        buf = io.BytesIO()
        wb.save(buf)
        xlsx_prev = self.c.post(
            "uploads/complaints/preview",
            headers=hdr,
            files={"file": ("sample.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
        self.assertEqual(xlsx_prev.status_code, 200, xlsx_prev.text)
        self.assertEqual(xlsx_prev.json()["valid_count"], 1)
        with self.session() as s:
            count_after_xlsx_preview = s.scalar(select(func.count()).select_from(Complaint))
        self.assertEqual(count_after_xlsx_preview, 2)
