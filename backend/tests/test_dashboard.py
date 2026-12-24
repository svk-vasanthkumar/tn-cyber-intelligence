import unittest
from datetime import date
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.dashboard import statistics
from app.core.database import Base
from app.models import Case, Complaint


class Dashboard(unittest.TestCase):
    @patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"})
    def test_counts(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(
                Complaint(
                    complaint_ref="X", description="Synthetic fixture", category="Test"
                )
            )
            db.flush()
            db.add(Case(complaint_id=1, status="partial"))
            db.commit()
            r = statistics(db, None)
            self.assertEqual(
                (r.review_queue, r.pending, r.categories), (1, 1, {"Test": 1})
            )
            self.assertEqual(statistics(db, date.max).total_complaints, 0)
