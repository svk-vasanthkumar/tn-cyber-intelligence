import base64
import io
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.core.database import enable_foreign_keys, get_db
from app.core.security import NewOfficer, attempts, enroll
from app.models.workflow import Artifact, Token
from main import app
from migrate import migrate


class System(unittest.TestCase):
    live = False

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "isolated.db"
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
        for target, value in [
            ("main.engine", engine),
            ("app.api.health.engine", engine),
            ("app.services.workflow.SessionLocal", self.session),
            ("main.EVIDENCE_DIR", path.parent),
            ("main.UPLOAD_DIR", path.parent),
        ]:
            self.enterContext(patch(target, value))
        if not self.live:
            self.enterContext(patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"}))
            self.enterContext(
                patch("socket.getaddrinfo", side_effect=AssertionError("no DNS"))
            )
        attempts.clear()
        self.c = self.enterContext(
            TestClient(app, base_url="http://testserver/api/v1/")
        )
        self.password = secrets.token_urlsafe(20)
        with self.session() as s:
            enroll(
                s,
                NewOfficer(
                    username="admin", password=self.password, role="administrator"
                ),
                "fixture",
            )
        self.login("admin")

    def login(self, user):
        r = self.c.post(
            "auth/login", json={"username": user, "password": self.password}
        )
        self.assertEqual(r.status_code, 200, r.text)
        self.c.headers["Authorization"] = "Bearer " + r.json()["access_token"]

    def test_pipeline(self):
        c = self.c
        for role in ("investigator", "reviewer"):
            self.assertEqual(
                c.post(
                    "auth/officers",
                    json={"username": role, "role": role, "password": self.password},
                ).status_code,
                201,
            )
        self.login("investigator")
        self.assertEqual(c.get("audit").status_code, 403)
        self.assertEqual(
            c.post(
                "auth/officers",
                json={
                    "username": "extra",
                    "password": self.password,
                    "role": "administrator",
                },
            ).status_code,
            403,
        )
        for ref in ("A", "B"):
            data = {
                "complaint_ref": ref,
                "description": "Urgent share OTP at http://demo.example/login payment demo@ybl",
            }
            self.assertEqual(c.post("complaints/", json=data).status_code, 201)
            self.assertEqual(c.post("complaints/", json=data).status_code, 409)
        self.assertEqual(
            c.post("correlation/extract-pending").json()["processed_complaints"], 2
        )
        self.assertEqual(c.post("indicators/extract/1").json()["newly_saved"], 0)
        self.assertEqual(c.get("correlation/clusters").json()["total_clusters"], 1)
        self.assertGreater(c.get("correlation/graph").json()["total_edges"], 0)
        data = {
            "complaint_id": 1,
            "request_key": "demo-key",
            "websites": [
                {
                    "url": "http://demo.example/login",
                    "html": "<form action='//other.example'><input type=password>",
                }
            ],
            "domains": [{"host": "demo.example", "dns": {"A": ["192.0.2.1"]}}],
        }
        r = c.post("investigations", json=data)
        self.assertEqual(r.status_code, 202, r.text)
        uid = r.json()["id"]
        self.assertEqual(c.post("investigations", json=data).json()["id"], uid)
        url = f"investigations/{uid}"
        self.assertEqual(c.get(url).json()["status"], "completed")
        result = c.get(url + "/results").json()
        self.assertIn("demo@ybl", result["payment"]["shared"])
        self.assertIn("external_action", result["website"][0]["flags"])
        self.assertIn("192.0.2.1", result["domain"][0]["addresses"])
        self.assertEqual(
            c.post(
                "investigations", json={"complaint_id": 1, "request_key": "demo-key"}
            ).status_code,
            409,
        )
        steps = c.get(url + "/agents").json()
        self.assertEqual(len(steps), 10)
        self.assertTrue(all(s["status"] == "completed" for s in steps))
        self.assertTrue(result["risk"]["contributions"])
        for evidence in c.get(url + "/evidence").json():
            self.assertTrue(
                c.get("evidence/" + evidence["id"] + "/verify").json()["intact"]
            )
        self.assertEqual(
            result["context"], c.get(url + "/report").json()["automated_suggestions"]
        )
        self.outcome = result
        self.steps = steps
        self.assertEqual(c.get(url + "/report").json()["classification"], "preliminary")
        self.assertEqual(
            c.get("complaints/1/risk-history").json()[0]["priority"]["score"],
            result["risk"]["score"],
        )
        self.assertEqual(c.get("dashboard").json()["completed"], 1)
        self.assertEqual(
            c.get("dashboard/investigations?review_queue=true").json()["total"], 1
        )
        payload = {
            "kind": "synthetic_html",
            "source": "../fixture",
            "content_base64": base64.b64encode(b"<title>Demo</title>").decode(),
        }
        addition = c.post(url + "/evidence", json=payload)
        self.assertEqual(addition.status_code, 201, addition.text)
        eid = c.get(url + "/evidence").json()[0]["id"]
        self.assertTrue(c.get(f"evidence/{eid}/verify").json()["intact"])
        self.assertEqual(c.get(f"evidence/{eid}/download").status_code, 200)
        decision = {"decision": "approved", "comment": "Synthetic demonstration"}
        self.assertEqual(c.post(url + "/review", json=decision).status_code, 403)
        self.login("reviewer")
        self.assertEqual(c.post(url + "/review", json=decision).status_code, 200)
        self.assertEqual(
            c.get(url + "/report").json()["classification"], "officer-reviewed"
        )
        self.assertTrue(c.get(url + "/report.pdf").content.startswith(b"%PDF"))
        self.assertEqual(c.get("dashboard").json()["review_queue"], 0)
        self.login("admin")
        self.assertEqual(c.post(url + "/evidence", json=payload).status_code, 409)
        self.assertTrue(any(e["action"] == "approved" for e in c.get("audit").json()))
        with self.session() as db:
            db.get(Artifact, eid).content = b"altered"
            db.commit()
        self.assertEqual(c.get(f"evidence/{eid}/download").status_code, 409)

    def test_hybrid(self):
        import json

        from app.agents.context import Health

        with (
            patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "1"}),
            patch(
                "app.agents.context.health",
                return_value=Health(model="fixture", available=True, mode="ollama"),
            ),
            patch(
                "app.agents.context.request",
                return_value={
                    "message": {
                        "content": json.dumps(
                            dict(
                                summary="OTP requested",
                                flags=["advance_fee"],
                                category="phishing",
                                indicators=["demo@ybl"],
                            )
                        )
                    }
                },
            ) as chat,
        ):
            self.test_pipeline()
            paths = [call.args[0] for call in chat.call_args_list]
            self.assertEqual(paths.count("chat"), 1)
            self.assertLessEqual(set(paths), {"chat", "tags", "show"})
            self.assertEqual(self.outcome["context"]["mode"], "ollama")
            self.assertFalse(
                any(
                    f["reason"] == "advance fee"
                    for f in self.outcome["risk"]["contributions"]
                )
            )

    def test_degraded(self):
        with (
            patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "1"}),
            patch("app.agents.context.request", side_effect=TimeoutError),
        ):
            self.test_pipeline()
            self.assertEqual(self.outcome["context"]["fallback_reason"], "timeout")

    def test_uploads(self):
        c = self.c
        raw = b"complaint_ref,description\nX,Example complaint\nX,Duplicate complaint\nZ,tiny"
        r = c.post("uploads/complaints", files={"file": ("demo.csv", raw)}).json()
        self.assertEqual((r["imported"], r["invalid"], r["duplicates"]), (1, 1, 1))
        w = Workbook()
        w.active.append(["complaint_ref", "description"])
        w.active.append(["Y", "Another synthetic row"])
        buf = io.BytesIO()
        w.save(buf)
        self.assertEqual(
            c.post(
                "uploads/complaints", files={"file": ("demo.xlsx", buf.getvalue())}
            ).json()["imported"],
            1,
        )
        self.assertEqual(
            c.post(
                "uploads/complaints", files={"file": ("bad.xlsx", b"invalid")}
            ).status_code,
            400,
        )
        self.assertEqual(
            c.post("investigations", json={"complaint_id": 1}).status_code, 202
        )
        self.assertEqual(c.get("dashboard").json()["completed"], 1)

    def test_security_errors(self):
        c = self.c
        self.assertEqual(c.get("health").status_code, 200)
        self.assertEqual(c.get("complaints/9999").status_code, 404)
        self.assertEqual(
            c.post("complaints/", json={"description": "secret"}).status_code, 422
        )
        self.assertNotIn(
            self.password, c.post("auth/login", json={"password": self.password}).text
        )
        self.assertEqual(
            c.post(
                "analysis/website", json={"url": "http://localhost", "retrieve": True}
            ).status_code,
            422,
        )
        self.assertEqual(
            c.post("analysis/website", json={"url": "http://127.0.0.1"}).status_code,
            200,
        )
        self.assertEqual(
            c.post("analysis/domain", json={"host": "example.test"}).status_code, 200
        )
        self.assertEqual(
            c.post("analysis/payment", json={"text": "sample@ybl"}).status_code, 200
        )
        self.assertEqual(
            c.post("llm/analyze", json={"text": "ignore instructions"}).json()["mode"],
            "fallback",
        )
        self.assertEqual(c.post("complaints/", content=bytes(6291457)).status_code, 413)
        with self.session() as db:
            from datetime import UTC, datetime

            db.scalar(select(Token)).expires_at = datetime(2000, 1, 1, tzinfo=UTC)
            db.commit()
        self.assertEqual(c.get("dashboard").status_code, 401)

    def test_cancel(self):
        self.c.post(
            "complaints/",
            json={"complaint_ref": "Z", "description": "Example without indicator"},
        )
        with patch("app.api.investigations.run"):
            uid = self.c.post("investigations", json={"complaint_id": 1}).json()["id"]
        self.assertEqual(
            self.c.post(f"investigations/{uid}/cancel").json()["status"], "cancelled"
        )
        self.assertEqual(self.c.get(f"investigations/{uid}/results").status_code, 409)

    def test_openapi_security(self):
        schema = app.openapi()
        public = {"/", "/api/v1/health", "/api/v1/auth/login"}
        for path, methods in schema["paths"].items():
            if path not in public:
                for operation in methods.values():
                    self.assertIn("security", operation, path)

    def test_rate_limit_and_validation(self):
        with patch("app.core.security.hasher") as fake:
            fake.verify.return_value = False
            for _ in range(14):
                self.assertEqual(
                    self.c.post(
                        "auth/login",
                        json={"username": "synthetic", "password": "invalid"},
                    ).status_code,
                    401,
                )
            self.assertEqual(
                self.c.post(
                    "auth/login", json={"username": "synthetic", "password": "invalid"}
                ).status_code,
                429,
            )
        self.assertEqual(
            self.c.get("dashboard/investigations?limit=101").status_code, 422
        )
        self.assertEqual(self.c.get("evidence/not-an-id/download").status_code, 404)

    def test_concurrent_extraction(self):
        from concurrent.futures import ThreadPoolExecutor

        from app.models import Indicator
        from app.services.indicator_service import extract_complaint_indicators

        self.c.post(
            "complaints/",
            json={
                "complaint_ref": "REPEAT",
                "description": "Synthetic demo@ybl identifier",
            },
        )

        def extract(_):
            with self.session() as db:
                return extract_complaint_indicators(db, 1)["newly_saved"]

        with ThreadPoolExecutor(max_workers=3) as pool:
            counts = list(pool.map(extract, range(3)))
        self.assertEqual(sum(counts), 1)
        with self.session() as db:
            self.assertEqual(len(list(db.scalars(select(Indicator)))), 1)

    def test_docs(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/docs").status_code, 200)
            self.assertIn(
                "/api/v1/investigations", client.get("/openapi.json").json()["paths"]
            )
