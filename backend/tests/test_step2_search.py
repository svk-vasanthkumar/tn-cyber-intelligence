import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from main import app
from migrate import migrate


class Step2ComplaintSearchTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "isolated_step2.db"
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
        attempts.clear()

        self.c = self.enterContext(
            TestClient(app, base_url="http://testserver/api/v1/")
        )
        self.password = secrets.token_urlsafe(20)
        with self.session() as s:
            enroll(
                s,
                NewOfficer(
                    username="inv.s2", password=self.password, role="investigator"
                ),
                "bootstrap",
            )
        token = self.c.post(
            "auth/login", json={"username": "inv.s2", "password": self.password}
        ).json()["access_token"]
        self.c.headers["Authorization"] = f"Bearer {token}"

    def test_search_across_ref_category_source_description(self):
        samples = [
            {
                "complaint_ref": "NCRP-ALPHA-001",
                "category": "UPI / Financial Fraud",
                "source": "ncrp_portal",
                "description": "Victim sent OTP via phishing link to fraud@ybl.",
            },
            {
                "complaint_ref": "NCRP-BETA-002",
                "category": "Investment Fraud",
                "source": "helpline_1930",
                "description": "Promised double returns on fake crypto platform.",
            },
        ]
        for row in samples:
            self.assertEqual(self.c.post("complaints/", json=row).status_code, 201)

        r_all = self.c.get("complaints/").json()
        self.assertEqual(r_all["total"], 2)

        r_ref = self.c.get("complaints/?q=alpha").json()
        self.assertEqual(r_ref["total"], 1)
        self.assertEqual(r_ref["items"][0]["complaint_ref"], "NCRP-ALPHA-001")

        r_cat = self.c.get("complaints/?q=investment").json()
        self.assertEqual(r_cat["total"], 1)
        self.assertEqual(r_cat["items"][0]["complaint_ref"], "NCRP-BETA-002")

        r_src = self.c.get("complaints/?q=helpline_1930").json()
        self.assertEqual(r_src["total"], 1)
        self.assertEqual(r_src["items"][0]["complaint_ref"], "NCRP-BETA-002")

        r_desc = self.c.get("complaints/?q=fraud@ybl").json()
        self.assertEqual(r_desc["total"], 1)
        self.assertEqual(r_desc["items"][0]["complaint_ref"], "NCRP-ALPHA-001")

        r_none = self.c.get("complaints/?q=no-such-record-xyz").json()
        self.assertEqual(r_none["total"], 0)
        self.assertEqual(r_none["items"], [])
