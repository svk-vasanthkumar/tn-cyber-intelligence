import unittest
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.review import Decision, review
from app.core.database import Base
from app.models import Complaint
from app.models.workflow import Case, Officer
from app.services.evidence import store


class ReviewTests(unittest.TestCase):
    def test_review(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(Complaint(complaint_ref="TEST", description="Synthetic review"))
            db.add(
                Officer(
                    username="mock",
                    role="reviewer",
                    password_hash="disabled",
                    active=False,
                )
            )
            db.flush()
            row = Case(complaint_id=1, status="completed")
            db.add(row)
            db.flush()
            file = store(db, row.id, "results", "fixture", b"{}")
            row.result = {"evidence": [file.id]}
            file.content = b"[]"
            db.commit()
            decision = Decision(
                decision="approved", comment="Reviewed synthetic records"
            )
            req = SimpleNamespace(state=SimpleNamespace(actor="mock"))
            with self.assertRaises(HTTPException):
                review(row.id, decision, req, db)
            file.content = b"{}"
            db.commit()
            self.assertEqual(review(row.id, decision, req, db).actor, "mock")
            with self.assertRaises(HTTPException):
                review(row.id, decision, req, db)
