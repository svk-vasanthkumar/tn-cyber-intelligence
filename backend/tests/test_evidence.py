import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import Case, Complaint
from app.services.evidence import LIMIT, intact, store


class EvidenceTests(unittest.TestCase):
    def test_integrity(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(Complaint(description="A synthetic fixture", complaint_ref="demo"))
            db.flush()
            db.add(Case(id="abc", complaint_id=1))
            db.flush()
            item = store(db, "abc", "json", "../../ignored", b"{}")
            self.assertTrue(intact(item))
            self.assertNotIn("/", item.id)
            item.content = b"[]"
            self.assertFalse(intact(item))
            with self.assertRaises(ValueError):
                store(db, "abc", "json", "test", bytes(LIMIT + 1))
